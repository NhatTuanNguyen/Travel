import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// Install the test-only PostgreSQL WASM engine separately from app dependencies.
const testRoot = process.env.VIVU_PG_TEST_ROOT || ".tools/phase2";
const require = createRequire(resolve(testRoot, "package.json"));
const { PGlite } = require("@electric-sql/pglite");
const sql = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [legacy, guard, migration, seed, queries, rollback] = await Promise.all([
  sql("../migrations/001_travel.sql"),
  sql("../migrations/002_legacy_payment_guard.sql"),
  sql("../migrations/003_relational_shadow.sql"),
  sql("../learning/phase2_seed.sql"),
  sql("../learning/phase2_queries.sql"),
  sql("../learning/phase2_rollback.sql"),
]);
const tripId = "00000000-0000-4000-8000-000000000101";
const authTrip = "00000000-0000-4000-8000-000000000102";
const lan = "00000000-0000-4000-8000-000000000201";
const minh = "00000000-0000-4000-8000-000000000202";
const outsider = "00000000-0000-4000-8000-000000000203";

async function database() {
  const db = new PGlite();
  // Local test shim only: Supabase provides these in actual deployments.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to anon,authenticated;
    grant execute on function auth.uid() to anon,authenticated;
    insert into auth.users values ('${lan}'),('${minh}'),('${outsider}');
  `);
  await db.exec(legacy);
  await db.exec(guard);
  return db;
}

const rows = async (db, statement, params = []) => (await db.query(statement, params)).rows;
const count = async (db, table, id = tripId) =>
  Number((await rows(db, `select count(*) as n from vivu.${table} where trip_id=$1`, [id]))[0].n);
const storedDoc = async (db, id = tripId) =>
  (await rows(db,"select doc from public.trips where id=$1",[id]))[0].doc;
const setDoc = (db,id,doc) => db.query("update public.trips set doc=$1::jsonb where id=$2",[JSON.stringify(doc),id]);
const rpc = (db,op,payload) => rows(db,"select public.travel($1,$2::jsonb) as result",[op,JSON.stringify(payload)]);
const become = async (db, id) => {
  // Use a session-local test setting, and the unprivileged role as Supabase does.
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  await db.exec("set role authenticated");
};
const balances = async (db,id=tripId) => (await rows(db,`
  with deltas as (
    select payer_key as member_key,amount_vnd as amount from vivu.expenses where trip_id=$1
    union all select member_key,-amount_vnd from vivu.expense_shares where trip_id=$1
    union all select from_key,amount_vnd from vivu.settlements where trip_id=$1
    union all select to_key,-amount_vnd from vivu.settlements where trip_id=$1
  )
  select m.member_key,coalesce(sum(d.amount),0) as amount from vivu.trip_members m
  left join deltas d using(member_key)
  where m.trip_id=$1 group by m.member_key,m.source_order order by m.source_order`,[id]))
  .map(({member_key,amount})=>[member_key,Number(amount)]);

const check = (message) => console.log("PASS", message);

let db = await database();
try {
  // Fresh install then seed twice.
  await db.exec(migration);
  await db.exec(seed);
  await db.exec(seed);
  assert.equal(await count(db,"trip_members"),4);
  assert.equal(await count(db,"activities"),2);
  assert.equal(await count(db,"expenses"),2);
  assert.equal(await count(db,"expense_shares"),7);
  assert.equal(await count(db,"settlements"),0);
  assert.deepEqual(await balances(db),[["Lan",700000],["Minh",-300000],["Vy",-300000],["An",-100000]]);
  check("fresh migration, repeatable seed, 1,000,000 VND expense reconciliation");
  const results=await db.exec(queries);
  assert.equal(results.length,6);
  assert.equal(Number(results[1].rows[0].spent_vnd),1000000);
  assert.equal(Number(results[5].rows[0].legacy_spent), Number(results[5].rows[0].projected_spent));
  check("all six learning queries run; reconciliation totals match");

  const doc = await storedDoc(db);
  doc.payments.push({from:"Minh",to:"Lan",amount:300000});
  await setDoc(db,tripId,doc);
  assert.equal(await count(db,"settlements"),1);
  assert.deepEqual(await balances(db),[["Lan",400000],["Minh",0],["Vy",-300000],["An",-100000]]);
  assert.equal(Number((await rows(db,"select sum(amount_vnd) as x from vivu.expenses where trip_id=$1",[tripId]))[0].x),1000000);
  assert.equal((await rows(db,"select recorded_at from vivu.settlements where trip_id=$1",[tripId]))[0].recorded_at,null);
  // Idempotent synchronization of an unchanged JSON document.
  await setDoc(db,tripId,doc);
  assert.equal(await count(db,"settlements"),1);
  check("settlement keeps expense total and legacy unknown timestamp; replay does not duplicate");

  // Odd split incl. zero-share and paying on behalf of other members.
  const odd = {...doc,payments:[],expenses:[
    {id:"odd",name:"Odd",date:"2027-01-10",amount:11,payer:"Lan",author:"Lan",people:["Minh","An"]},
    {id:"zero",name:"Zero",date:"2027-01-10",amount:1,payer:"Lan",author:"Lan",people:["Vy","An"]},
  ]};
  await setDoc(db,tripId,odd);
  const parts=await rows(db,"select expense_key,member_key,amount_vnd from vivu.expense_shares where trip_id=$1 order by expense_key,share_order",[tripId]);
  assert.deepEqual(parts.map(x=>[x.expense_key,x.member_key,Number(x.amount_vnd)]),
    [["odd","Minh",6],["odd","An",5],["zero","Vy",1],["zero","An",0]]);
  assert.deepEqual(await balances(db),[["Lan",12],["Minh",-6],["Vy",-1],["An",-5]]);
  check("11 VND split 6/5; 1 VND split 1/0; payer outside participant list");

  for (const [label,mutate] of [
    ["negative money", x=>x.expenses[0].amount=-1],
    ["duplicate share", x=>x.expenses[0].people=["Minh","Minh"]],
    ["duplicate member", x=>x.members.push({...x.members[1]})],
    ["duplicate expense", x=>x.expenses.push({...x.expenses[0]})],
    ["foreign payer", x=>x.expenses[0].payer="Unknown"],
    ["empty people", x=>x.expenses[0].people=[]],
    ["invalid end date", x=>x.end="2027-01-01"],
    ["outside activity date", x=>x.events[0].date="2027-01-20"],
    ["removed owner", x=>x.members[0].removed=true],
    ["self settlement", x=>x.payments.push({from:"Lan",to:"Lan",amount:1})],
  ]) {
    const bad=structuredClone(odd);mutate(bad);
    await assert.rejects(setDoc(db,tripId,bad));
    assert.deepEqual(await storedDoc(db),odd);
    assert.equal(await count(db,"expenses"),2);
    check("reject and roll back legacy + shadow: "+label);
  }
  // Deferred check validates a direct privileged write at COMMIT.
  await db.exec("begin");
  await db.query("update vivu.expense_shares set amount_vnd=3 where trip_id=$1 and expense_key='odd' and member_key='Minh'",[tripId]);
  await assert.rejects(db.exec("commit"), /shares must sum to amount/);
  await db.exec("rollback");
  assert.deepEqual(await balances(db),[["Lan",12],["Minh",-6],["Vy",-1],["An",-5]]);
  check("deferred sum constraint rolls back mismatched shares on commit");

  // Exercise the actual legacy RPC, not just direct SQL.
  await become(db,lan);
  await rpc(db,"create",{id:authTrip,name:"RPC trip",place:"",start:"2027-01-10",end:"2027-01-12",budget:0,members:[{name:"Lan"}]});
  let list=(await rpc(db,"list",{}))[0].result;
  assert.equal(list.length,1);
  assert.equal(await count(db,"trip_members",authTrip),1);
  assert.equal((await rows(db,"select count(*) n from vivu.profiles"))[0].n,1);
  const token=(await rpc(db,"invite",{id:authTrip}))[0].result;
  assert.ok(token);
  await assert.rejects(db.exec("insert into vivu.expense_categories values('bad','bad')"),/permission denied/);
  await assert.rejects(db.query("select vivu.sync_trip($1,'{}'::jsonb,null,null)",[authTrip]),/permission denied/);
  check("legacy create/list/invite and protected normalized writes");

  await become(db,minh);
  assert.equal((await rows(db,"select * from vivu.trips")).length,0);
  assert.equal((await rpc(db,"preview",{token}))[0].result.name,"RPC trip");
  await rpc(db,"join",{token,name:"Minh"});
  assert.equal(await count(db,"trip_members",authTrip),2);
  assert.equal((await rows(db,"select * from vivu.trip_invites")).length,0);
  list=(await rpc(db,"list",{}))[0].result;
  let current=list[0];
  current.expenses.push({id:"e",author:minh,payer:lan,name:"Meal",category:"Khác",date:"2027-01-10",amount:11,people:[lan,minh]});
  await rpc(db,"save",current);
  assert.equal(await count(db,"expenses",authTrip),1);
  await assert.rejects(rpc(db,"save",current),/Dữ liệu đã thay đổi/);
  check("legacy join/save, RLS membership, stale-version rejection");
  current=(await rpc(db,"list",{}))[0].result[0];
  current.payments.push({from:minh,to:lan,amount:5},{from:minh,to:lan,amount:5});
  await rpc(db,"save",current);
  assert.equal(await count(db,"settlements",authTrip),2);
  current=(await rpc(db,"list",{}))[0].result[0];
  current.payments.pop();
  await assert.rejects(rpc(db,"save",current),/Sai lịch sử thanh toán/);
  assert.equal(await count(db,"settlements",authTrip),2);
  check("legacy guard preserves duplicate payment occurrences and rejects removing history");

  await become(db,outsider);
  assert.equal((await rows(db,"select * from vivu.trips")).length,0);
  assert.equal(await count(db,"expenses",authTrip),0);
  await become(db,lan);
  await rpc(db,"remove",{id:authTrip,member:minh});
  assert.equal(await count(db,"trip_members",authTrip),2);
  assert.equal(await count(db,"expenses",authTrip),1);
  await become(db,minh);
  assert.equal((await rows(db,"select * from vivu.trips")).length,0);
  assert.equal(await count(db,"expense_shares",authTrip),0);
  await db.exec("reset role");
  assert.equal((await rows(db,"select is_removed from vivu.trip_members where trip_id=$1 and member_key=$2",[authTrip,minh]))[0].is_removed,true);
  assert.ok((await rows(db,"select revoked_at from vivu.trip_invites where token=$1",[token]))[0].revoked_at);
  check("outsider denied, member removal preserves financial history and revokes invite access");
} finally {
  await db.close();
}

// Upgrade a database with existing JSON documents; compare exact source doc.
db = await database();
try {
  await db.exec(seed);
  const before = await storedDoc(db);
  await db.exec(migration);
  assert.deepEqual(await storedDoc(db),before);
  assert.equal(await count(db,"expenses"),2);
  assert.equal(await count(db,"expense_shares"),7);
  check("upgrade preserves original document and backfills relational rows");
  await db.exec(rollback);
  assert.deepEqual(await storedDoc(db),before);
  assert.equal((await rows(db,"select to_regnamespace('vivu') as s"))[0].s,null);
  check("phase-2 rollback leaves 001 schema and data intact");
} finally {
  await db.close();
}

// An invalid historic document must abort the whole migration, not disappear.
db = await database();
try {
  await db.exec(seed);
  const bad = await storedDoc(db);
  bad.expenses[0].payer="missing";
  await setDoc(db,tripId,bad);
  await assert.rejects(db.exec(migration),/Phase 2 backfill failed/);
  await db.exec("rollback");
  assert.deepEqual(await storedDoc(db),bad);
  assert.equal((await rows(db,"select to_regnamespace('vivu') as s"))[0].s,null);
  check("invalid historic document aborts migration without changing original data");
} finally {
  await db.close();
}
