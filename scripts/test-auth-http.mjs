// Exercise actual Next proxy and OAuth handler with a loopback auth mock.
// Only synthetic users/tokens. No mail, OAuth provider or real database.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";

const fakeKey = "sb_publishable_test_only";
const user = { id:"00000000-0000-4000-8000-000000000001", aud:"authenticated", role:"authenticated", email:"test@example.invalid", app_metadata:{}, user_metadata:{display_name:"Test"}, created_at:"2025-01-01T00:00:00Z" };
const now = () => Math.floor(Date.now()/1000);
const jwt = exp => [Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),Buffer.from(JSON.stringify({sub:user.id,aud:"authenticated",role:"authenticated",exp})).toString("base64url"),"synthetic"].join(".");
const session = (expired=false) => ({ access_token:jwt(now()+(expired?-300:3600)),token_type:"bearer",refresh_token:"synthetic-refresh",expires_in:3600,expires_at:now()+(expired?-300:3600),user });
const encode = value => "base64-"+Buffer.from(JSON.stringify(value)).toString("base64url");
const key = "sb-127-auth-token";
const cookie = (value) => key+"="+encode(value);
let refreshes=0, verifies=0, exchanges=0, rejected=false;
const mock = createServer(async (req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  const body=JSON.parse(Buffer.concat(chunks).toString()||"{}");
  let result, status=200;
  if(req.url==="/auth/v1/user") {
    verifies++;
    if(rejected || !req.headers.authorization?.startsWith("Bearer ")) { status=401;result={code:"bad_jwt",message:"invalid"}; }
    else result=user;
  } else if(req.url==="/auth/v1/token?grant_type=refresh_token") {
    refreshes++;
    assert.equal(body.refresh_token,"synthetic-refresh");
    result=session();
  } else if(req.url==="/auth/v1/token?grant_type=pkce") {
    exchanges++;
    assert.equal(body.auth_code,"synthetic-code");
    assert.equal(body.code_verifier,"synthetic-verifier");
    result=session();
  } else {status=404;result={message:"Unknown endpoint"};}
  res.writeHead(status,{"content-type":"application/json"});res.end(JSON.stringify(result));
});
const listen=async s=>{s.listen(0,"127.0.0.1");await once(s,"listening");return s.address().port};
const upstreamPort=await listen(mock);
const probe=createServer();const port=await listen(probe);await new Promise(r=>probe.close(r));
const base="http://127.0.0.1:"+port;
let logs="", failed=false;
const child=spawn(process.execPath,[resolve("node_modules/next/dist/bin/next"),"dev","--webpack","--hostname","127.0.0.1","--port",String(port)],{
  env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:"+upstreamPort,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:fakeKey,NEXT_PUBLIC_GOOGLE_AUTH_ENABLED:"true",NEXT_TELEMETRY_DISABLED:"1"},
  stdio:["ignore","pipe","pipe"],
});
child.stdout.on("data",d=>logs+=d);child.stderr.on("data",d=>logs+=d);
// Cold webpack compilation of the travel shell can take over one minute on constrained runners.
const get = (path,cookies) => fetch(base+path,{redirect:"manual",headers:cookies?{Cookie:cookies}:{},signal:AbortSignal.timeout(180000)});
const location = res => new URL(res.headers.get("location"),base);
try {
  let ready=false;
  for(let i=0;i<120;i++){
    if(child.exitCode!==null)throw Error("Next stopped");
    try{const r=await get("/api/travel");if(r.status===405){ready=true;break;}}catch{}
    await delay(500);
  }
  assert.ok(ready,"App did not start");
  let r=await get("/trips");
  assert.equal(r.status,307); assert.equal(location(r).pathname,"/login"); assert.equal(location(r).searchParams.get("next"),"/trips");
  assert.match(r.headers.get("cache-control"),/no-store/);
  r=await get("/invite/abc123");assert.equal(location(r).searchParams.get("next"),"/invite/abc123");
  r=await get("/profile");assert.equal(location(r).pathname,"/login");
  r=await get("/login");assert.equal(r.status,200);const login=await r.text();assert.match(login,/type="password"/);assert.match(login,/Gửi mã đăng nhập/);assert.match(login,/Tiếp tục với Google/);
  assert.ok(login.indexOf('type="password"')<login.indexOf("Tiếp tục với Google"),"Password login precedes Google");
  r=await get("/reset-password?next=%2Finvite%2Fabc123");assert.equal(r.status,307);assert.equal(location(r).pathname,"/login");assert.equal(location(r).searchParams.get("next"),"/invite/abc123");
  r=await get("/reset-password?next=%2Fprofile",cookie(session()));assert.equal(r.status,200);assert.match(await r.text(),/Đặt mật khẩu mới/);assert.match(r.headers.get("cache-control"),/no-store/);
  r=await get("/login?next=//evil.example",cookie(session()));assert.equal(location(r).pathname,"/trips");assert.equal(location(r).host,new URL(base).host);
  assert.ok(verifies>0);
  r=await get("/trips",cookie(session(true)));assert.equal(r.status,200);assert.ok(refreshes>0);
  assert.ok(r.headers.getSetCookie().some(x=>x.startsWith(key+"=")));assert.match(r.headers.get("cache-control"),/no-store/);
  rejected=true;r=await get("/trips",cookie(session()));assert.equal(location(r).pathname,"/login");rejected=false;
  r=await get("/auth/callback?code=synthetic-code",key+"-code-verifier="+encode("synthetic-verifier")+"; vivu-oauth-next="+encodeURIComponent("/invite/abc123"));
  assert.equal(exchanges,1);assert.equal(location(r).pathname,"/invite/abc123");
  assert.ok(r.headers.getSetCookie().some(x=>x.startsWith(key+"=")), "OAuth callback must set auth cookie");
  assert.match(r.headers.get("cache-control"),/no-store/);
  r=await get("/auth/callback?code=synthetic-code&next=//evil.example");assert.equal(location(r).pathname,"/login");assert.equal(location(r).searchParams.get("error"),"oauth");
  assert.equal(exchanges,1);
  r=await get("/auth/callback?code=synthetic-code",key+"-code-verifier="+encode("synthetic-verifier/recovery")+"; vivu-oauth-next="+encodeURIComponent("/invite/abc123"));
  assert.equal(exchanges,2);assert.equal(location(r).pathname,"/reset-password");assert.equal(location(r).searchParams.get("next"),"/invite/abc123");
  assert.ok(r.headers.getSetCookie().some(x=>x.startsWith(key+"=")));
  assert.match(r.headers.get("cache-control"),/no-store/);
  console.log("PASS actual Next auth HTTP: protected pages/reset, invite return, password-first UI, unsafe return rejected, verified/expired/invalid sessions, OAuth and recovery PKCE callback and no-store cookies");
}catch(e){failed=true;console.error(e,logs.slice(-7000));}
finally{child.kill("SIGTERM");if(mock.listening)await new Promise(r=>mock.close(r));if(child.exitCode===null)await Promise.race([once(child,"exit"),delay(5000)]);if(child.exitCode===null)child.kill("SIGKILL");}
if(failed)process.exitCode=1;
