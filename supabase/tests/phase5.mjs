import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require=createRequire(resolve(process.env.VIVU_PG_TEST_ROOT||".tools/phase2","package.json"));
const {PGlite}=require("@electric-sql/pglite");
const db=new PGlite();
const lan="00000000-0000-4000-8000-000000000201",minh="00000000-0000-4000-8000-000000000202",outsider="00000000-0000-4000-8000-000000000203",id="00000000-0000-4000-8000-000000000101";
const become=async user=>{await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);await db.exec("set role authenticated");};
const rpc=async(op,payload)=> (await db.query("select public.travel($1,$2::jsonb) as result",[op,JSON.stringify(payload)])).rows[0].result;
try{
  await db.exec(`create role anon;create role authenticated;create schema auth;
  create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
  insert into auth.users values ('${lan}'),('${minh}'),('${outsider}');`);
  for(const f of ["001_travel.sql","002_legacy_payment_guard.sql","003_relational_shadow.sql","004_rest_operations.sql"])
    await db.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
  await become(lan);
  await rpc("create",{id,name:"Test",place:"Hội An",start:"2026-12-28",end:"2026-12-30",budget:1000,cover:"",members:[{name:"Lan"}]});
  assert.equal((await rpc("get",{id})).owner,lan);
  const invite=await rpc("invite",{id});
  await become(outsider);assert.equal(await rpc("get",{id}),null);assert.equal(await rpc("get",{id:"00000000-0000-4000-8000-000000000999"}),null);
  await assert.rejects(rpc("delete",{id,version:0}));
  await become(minh);await rpc("join",{token:invite,name:"Minh"});assert.equal((await rpc("get",{id})).version,1);
  await assert.rejects(rpc("delete",{id,version:1}),/Chỉ chủ chuyến/);
  await become(lan);await assert.rejects(rpc("delete",{id,version:0}),/Dữ liệu đã thay đổi/);
  const second=await rpc("invite",{id});assert.notEqual(second,invite);
  await assert.rejects(rpc("revoke",{id,token:invite}),/Link đã hết hạn/);
  assert.ok(await rpc("preview",{token:second}));
  await rpc("revoke",{id,token:second});await assert.rejects(rpc("preview",{token:second}));
  await rpc("delete",{id,version:1});assert.equal(await rpc("get",{id}),null);
  await db.exec("reset role");
  const count=async table=>(await db.query("select count(*) as n from "+table)).rows[0].n;
  assert.equal(Number(await count("public.trips")),0);
  for(const table of ["trips","trip_members","trip_invites","activities","expenses","expense_shares","settlements"])assert.equal(Number(await count("vivu."+table)),0);
  console.log("PASS Phase 5 PostgreSQL: scoped get, owner-only/versioned delete, exact invite revocation, relational cascade");
}finally{await db.close();}
