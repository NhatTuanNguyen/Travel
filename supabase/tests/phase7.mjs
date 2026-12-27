import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {resolve} from "node:path";
const require=createRequire(resolve(process.env.VIVU_PG_TEST_ROOT||".tools/phase2","package.json"));
const {PGlite}=require("@electric-sql/pglite");
const db=new PGlite();
const lan="00000000-0000-4000-8000-000000000201",minh="00000000-0000-4000-8000-000000000202",an="00000000-0000-4000-8000-000000000203",id="00000000-0000-4000-8000-000000000101";
const become=async user=>{await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);await db.exec("set role authenticated");};
const rpc=async(op,payload)=>(await db.query("select public.travel($1,$2::jsonb) as result",[op,JSON.stringify(payload)])).rows[0].result;
const read=async()=>(await db.query("select signal_id,trip_id,version from vivu.trip_sync")).rows;
try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
    insert into auth.users values ('${lan}'),('${minh}'),('${an}');`);
  for(const f of ["001_travel.sql","002_legacy_payment_guard.sql","003_relational_shadow.sql","004_rest_operations.sql","005_authorization.sql"])
    await db.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
  await become(lan);await rpc("create",{id,name:"Test",place:"Hội An",start:"2026-12-28",end:"2026-12-30",members:[{name:"Lan"}]});
  const invite=await rpc("invite",{id});
  await db.exec("reset role");
  // PGlite can exercise publication membership without a Realtime server.
  let publication=false;
  try{await db.exec("create publication supabase_realtime");publication=true;}catch{}
  await db.exec(await readFile(new URL("../migrations/006_realtime.sql",import.meta.url),"utf8"));
  if(publication){
    const rows=(await db.query("select schemaname,tablename from pg_publication_tables where pubname='supabase_realtime'")).rows;
    assert.deepEqual(rows,[{schemaname:"vivu",tablename:"trip_sync"}]);
  }
  await become(lan);const signal=(await read())[0];assert.equal(signal.trip_id,id);assert.equal(signal.version,0);assert.notEqual(signal.signal_id,id);
  await become(an);assert.deepEqual(await read(),[]);
  await become(minh);await rpc("join",{token:invite,name:"Minh"});assert.equal((await read())[0].version,1);
  let doc=await rpc("get",{id});doc.events.push({id:"a",name:"Cafe",date:doc.start,time:"",place:"",note:""});await rpc("save",doc);
  assert.equal((await read())[0].version,2);
  await assert.rejects(db.exec("update vivu.trip_sync set version=99"),/permission denied/);
  await become(lan);assert.equal((await read())[0].signal_id,signal.signal_id);
  await rpc("remove",{id,member:minh});assert.equal((await read())[0].version,3);
  await become(minh);assert.deepEqual(await read(),[]);
  await become(lan);await rpc("delete",{id,version:3});assert.deepEqual(await read(),[]);
  console.log("PASS Phase 7: backfill, opaque signal ID, transactional revision, RLS removal and cascade"+(publication?", publication membership":"; publication requires hosted verification"));
}finally{await db.close();}
