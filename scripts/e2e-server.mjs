// Browser-test fixture: actual Next.js app and PostgreSQL migration chain,
// with a synthetic Auth/PostgREST adapter on loopback. Never a hosted project.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { listMigrationFiles } from "./migration-files.mjs";

const appPort=Number(process.env.VIVU_E2E_APP_PORT??3041), mockPort=Number(process.env.VIVU_E2E_SUPABASE_PORT??55431);
const appOrigin="http://127.0.0.1:"+appPort, mockOrigin="http://127.0.0.1:"+mockPort;
const apiKey="sb_publishable_e2e_fixture";
const accounts=new Map([
  ["admin@example.invalid",{id:"00000000-0000-4000-8000-000000000299",name:"Quản trị thử nghiệm"}],
  ["lan@example.invalid",{id:"00000000-0000-4000-8000-000000000201",name:"Lan"}],
  ["minh@example.invalid",{id:"00000000-0000-4000-8000-000000000202",name:"Minh"}],
  ["an@example.invalid",{id:"00000000-0000-4000-8000-000000000203",name:"An"}],
  ["navigation@example.invalid",{id:"00000000-0000-4000-8000-000000000207",name:"Navigation"}],
  ["server-stall@example.invalid",{id:"00000000-0000-4000-8000-000000000205",name:"Server stall"}],
  ["server-rate@example.invalid",{id:"00000000-0000-4000-8000-000000000206",name:"Server rate"}],
  ["recover@example.invalid",{id:"00000000-0000-4000-8000-000000000204",name:"Phục hồi",password:"Fixture-Old-Password!"}],
]);
const userFor=(email,a)=>({id:a.id,email,aud:"authenticated",role:"authenticated",app_metadata:{provider:"email"},user_metadata:{display_name:a.name},created_at:"2026-01-01T00:00:00Z",email_confirmed_at:a.confirmed===false?null:"2026-01-01T00:00:00Z"});
const tokens=new Map(), refreshes=new Map(), sent=new Map();
function newSession(email){
  const account=accounts.get(email);
  const exp=Math.floor(Date.now()/1000)+3600;
  const token=["eyJhbGciOiJIUzI1NiJ9",Buffer.from(JSON.stringify({sub:account.id,exp,session_id:crypto.randomUUID(),role:"authenticated",aud:"authenticated"})).toString("base64url"),"synthetic"].join(".");
  const refresh=crypto.randomUUID();tokens.set(token,email);refreshes.set(refresh,email);
  return {access_token:token,refresh_token:refresh,expires_at:exp,expires_in:3600,token_type:"bearer",user:userFor(email,account)};
}
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,created_at timestamptz default now(),raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
  create schema storage;
  create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,created_at timestamptz default now(),unique(bucket_id,name));
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;grant select,insert,delete on storage.objects to authenticated;`);
for(const [email,account] of accounts)await db.query("insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,$3::jsonb)",[account.id,email,JSON.stringify({display_name:account.name})]);
for(const file of await listMigrationFiles())
  await db.exec(await readFile(new URL("../supabase/migrations/"+file,import.meta.url),"utf8"));
await db.query("insert into vivu.admin_users(user_id) values ($1)",[accounts.get("admin@example.invalid").id]);

const photoBytes=new Map();
const asUser=(email,work)=>db.transaction(async tx=>{
  await tx.exec("set local role authenticated");
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[accounts.get(email).id]);
  return work(tx);
});
const mock=createServer(async(req,res)=>{
  const headers={"content-type":"application/json","access-control-allow-origin":appOrigin,"access-control-allow-methods":"GET,POST,PUT,DELETE,OPTIONS","access-control-allow-headers":req.headers["access-control-request-headers"]??"authorization,apikey,content-type,x-client-info,x-supabase-api-version","vary":"Origin","x-supabase-api-version":"2024-01-01","access-control-expose-headers":"x-supabase-api-version"};
  const send=(status,body)=>{res.writeHead(status,headers);res.end(JSON.stringify(body));};
  if(req.method==="OPTIONS"){res.writeHead(204,headers);res.end();return;}
  try{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const raw=Buffer.concat(chunks);
    const multipart=(req.headers["content-type"]??"").startsWith("multipart/form-data");
    const body=multipart?null:JSON.parse(raw.toString()||"{}");
    const url=new URL(req.url,mockOrigin);
    const token=(req.headers.authorization??"").replace(/^Bearer /,""),email=tokens.get(token);
    if(req.headers.apikey!==apiKey)return send(401,{code:"bad_jwt",message:"Unknown test key"});
    if(url.pathname==="/auth/v1/otp"){
      if(!accounts.has(body.email))return send(400,{code:"email_address_not_authorized",message:"Fixture only"});
      sent.set(body.email,"email");return send(200,{});
    }
    // Synthetic native Auth endpoints; passwords and OTPs are fixture-only and
    // never persisted to production or sent to an external service.
    if(url.pathname==="/auth/v1/signup"){
      const existing=accounts.get(body.email);
      if(existing)return send(200,{...userFor(body.email,existing),identities:[]});
      if(typeof body.password!=="string"||body.password.length<8)return send(422,{code:"weak_password",message:"Weak fixture password"});
      const account={id:crypto.randomUUID(),name:body.data?.display_name||body.email.split("@")[0],password:body.password,confirmed:false};
      await db.query("insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,$3::jsonb)",[account.id,body.email,JSON.stringify({display_name:account.name})]);
      accounts.set(body.email,account);sent.set(body.email,"signup");
      return send(200,userFor(body.email,account));
    }
    if(url.pathname==="/auth/v1/resend"&&body.type==="signup"){
      const account=accounts.get(body.email);
      if(account?.confirmed===false)sent.set(body.email,"signup");
      return send(200,{});
    }
    if(url.pathname==="/auth/v1/recover"){
      if(accounts.has(body.email))sent.set(body.email,"recovery");
      // Match the hosted privacy contract for unknown emails.
      return send(200,{});
    }
    if(url.pathname==="/auth/v1/verify"){
      if(body.token!=="123456"||(sent.get(body.email)!==body.type&&!(sent.get(body.email)==="signup"&&body.type==="email")))return send(400,{code:"otp_expired",message:"Invalid fixture code"});
      sent.delete(body.email);const account=accounts.get(body.email);
      if(!account)return send(400,{code:"otp_expired",message:"Invalid fixture code"});
      if(body.type==="signup"||body.type==="email")account.confirmed=true;
      return send(200,newSession(body.email));
    }
    if(url.pathname==="/auth/v1/token"&&url.searchParams.get("grant_type")==="password"){
      const account=accounts.get(body.email);
      if(!account||!account.password||account.password!==body.password)return send(400,{code:"invalid_credentials",message:"Invalid fixture credentials"});
      if(account.confirmed===false)return send(400,{code:"email_not_confirmed",message:"Unconfirmed fixture email"});
      return send(200,newSession(body.email));
    }
    if(url.pathname==="/auth/v1/token"&&url.searchParams.get("grant_type")==="refresh_token"){
      const account=refreshes.get(body.refresh_token);
      return account?send(200,newSession(account)):send(401,{code:"refresh_token_not_found",message:"Invalid refresh"});
    }
    if(!email)return send(401,{code:"bad_jwt",message:"Missing fixture session"});
    if(url.pathname==="/auth/v1/user"){
      // Only synthetic identities simulate Auth server failures. A partial
      // response body tests server-side abort, not just delayed headers.
      if(req.method==="GET" && email==="server-stall@example.invalid"){
        res.writeHead(200,headers);res.write("{");return;
      }
      if(req.method==="GET" && email==="server-rate@example.invalid")
        return send(429,{code:"over_request_rate_limit",message:"Fixture rate limit"});
      const account=accounts.get(email);
      if(req.method==="PUT"){
        if(body.data?.display_name)account.name=body.data.display_name;
        if(typeof body.password==="string"){
          if(body.password.length<8)return send(422,{code:"weak_password",message:"Weak fixture password"});
          if(body.password===account.password)return send(422,{code:"same_password",message:"Same fixture password"});
          account.password=body.password;
        }
      }
      return send(200,userFor(email,account));
    }
    if(url.pathname==="/auth/v1/logout"){tokens.delete(token);return send(200,{});}
    const bucket="vivu-trip-photos",objectRoot="/storage/v1/object/"+bucket;
    if(url.pathname==="/storage/v1/object/list/"+bucket&&req.method==="POST"){
      const rows=await asUser(email,async tx=>(await tx.query("select id,name,created_at from storage.objects where bucket_id=$1 and name like $2 order by created_at desc limit $3 offset $4",[bucket,body.prefix+"/%",body.limit,body.offset])).rows);
      return send(200,rows.map(r=>({...r,name:r.name.split("/").at(-1),updated_at:r.created_at,metadata:{}})));
    }
    if(url.pathname===objectRoot&&req.method==="DELETE"){
      const names=body.prefixes??[];
      const rows=await asUser(email,async tx=>(await tx.query("delete from storage.objects where bucket_id=$1 and name=any($2::text[]) returning name",[bucket,names])).rows);
      for(const r of rows)photoBytes.delete(r.name);
      return send(200,rows);
    }
    if(url.pathname.startsWith(objectRoot+"/")){
      const name=decodeURIComponent(url.pathname.slice(objectRoot.length+1));
      if(req.method==="POST"){
        const form=await new Request(url,{method:"POST",headers:{"content-type":req.headers["content-type"]},body:raw}).formData();
        const blob=form.get("");
        if(!(blob instanceof Blob))return send(400,{message:"Missing fixture photo"});
        const row=await asUser(email,async tx=>(await tx.query("insert into storage.objects(bucket_id,name) values($1,$2) returning id",[bucket,name])).rows[0]);
        photoBytes.set(name,{bytes:Buffer.from(await blob.arrayBuffer()),type:blob.type});
        return send(200,{Id:row.id,Key:bucket+"/"+name});
      }
      if(req.method==="GET"){
        const rows=await asUser(email,async tx=>(await tx.query("select id from storage.objects where bucket_id=$1 and name=$2",[bucket,name])).rows);
        const file=photoBytes.get(name);
        if(!rows.length||!file)return send(404,{message:"Not found"});
        res.writeHead(200,{...headers,"content-type":file.type,"cache-control":"no-store"});res.end(file.bytes);return;
      }
    }
    if(url.pathname==="/rest/v1/rpc/is_vivu_admin"){
      const result=await asUser(email,async tx=>(await tx.query("select public.is_vivu_admin() as result")).rows[0].result);
      return send(200,result);
    }
    if(url.pathname==="/rest/v1/rpc/vivu_feature_enabled"){
      const result=await asUser(email,async tx=>(await tx.query("select public.vivu_feature_enabled($1) as result",[body.p_key])).rows[0].result);
      return send(200,result);
    }
    if(url.pathname==="/rest/v1/rpc/vivu_admin"){
      const result=await asUser(email,async tx=>(await tx.query("select public.vivu_admin($1,$2::jsonb) as result",[body.op,JSON.stringify(body.payload)])).rows[0].result);
      return send(200,result);
    }
    if(url.pathname==="/rest/v1/rpc/feedback"){
      const result=await asUser(email,async tx=>(await tx.query("select public.feedback($1,$2::jsonb) as result",[body.op,JSON.stringify(body.payload)])).rows[0].result);
      return send(200,result);
    }
    if(url.pathname==="/rest/v1/rpc/demo_trip"){
      const result=await asUser(email,async tx=>(await tx.query("select public.demo_trip($1,$2::jsonb) as result",[body.p_op,JSON.stringify(body.p_payload)])).rows[0].result);
      return send(200,result);
    }
    if(url.pathname==="/rest/v1/rpc/packing"){
      const result=await asUser(email,async tx=>(await tx.query("select public.packing($1,$2,$3::jsonb) as result",[body.p_op,body.p_trip,JSON.stringify(body.p_payload)])).rows[0].result);
      return send(200,result);
    }
    if(url.pathname==="/rest/v1/rpc/trip_membership"){
      const result=await asUser(email,async tx=>(await tx.query("select public.trip_membership($1,$2::jsonb) as result",[body.op,JSON.stringify(body.payload)])).rows[0].result);
      return send(200,result);
    }
    if(url.pathname==="/rest/v1/rpc/travel"){
      const result=await asUser(email,async tx=>(await tx.query("select public.travel($1,$2::jsonb) as result",[body.op,JSON.stringify(body.payload)])).rows[0].result);
      return send(200,result);
    }
    return send(404,{message:"Unknown fixture endpoint"});
  }catch(error){
    const status=error.code==="42501"?403:error.code==="PT429"?429:error.code==="PT423"?423:error.code==="P0002"?404:error.code==="40001"||error.code==="23505"?409:400;
    send(status,{code:error.code??"P0001",message:error.message??"Fixture failure"});
  }
});
mock.listen(mockPort,"127.0.0.1");await once(mock,"listening");
const mode=process.env.VIVU_E2E_PRODUCTION==="1"?["start"]:["dev","--webpack"];
const child=spawn(process.execPath,[resolve("node_modules/next/dist/bin/next"),...mode,"--hostname","127.0.0.1","--port",String(appPort)],{
  env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:mockOrigin,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:apiKey,NEXT_PUBLIC_GOOGLE_AUTH_ENABLED:"false",NEXT_TELEMETRY_DISABLED:"1"},stdio:"inherit",
});
let stopping=false;
async function stop(){if(stopping)return;stopping=true;child.kill("SIGTERM");mock.closeAllConnections();await new Promise(r=>mock.close(r));await db.close();process.exit(0);}
process.on("SIGTERM",stop);process.on("SIGINT",stop);
child.on("exit",code=>{if(!stopping){console.error("Next exited",code);process.exit(code??1);}});
