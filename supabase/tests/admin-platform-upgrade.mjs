// Upgrade an existing ViVu database from the exact previously released 013
// chain. Verify additive migrations and cross-feature authorization end to end.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listMigrationFiles } from "../../scripts/migration-files.mjs";

const admin = "00000000-0000-4000-8000-000000000301";
const ordinary = "00000000-0000-4000-8000-000000000302";
const other = "00000000-0000-4000-8000-000000000303";
const tripId = "00000000-0000-4000-8000-000000000300";
const db = new PGlite();
const rpc = async (fn, op, payload = {}) => (
  await db.query(`select public.${fn}($1,$2::jsonb) as result`, [op, JSON.stringify(payload)])
).rows[0].result;
const become = async (id) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec(id ? "set role authenticated" : "set role anon");
};
const denied = (p, code) => assert.rejects(p, e => e.code === code);
const isAdmin = async () => (await db.query("select public.is_vivu_admin() as result")).rows[0].result;
try {
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key, email text, created_at timestamptz default now(),
      raw_user_meta_data jsonb, encrypted_password text);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;
    grant execute on function auth.uid() to anon,authenticated;
    create schema storage;
    create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;grant select,insert,delete on storage.objects to authenticated;
  `);
  for (const [id,name] of [[admin,"Admin"],[ordinary,"Ordinary"],[other,"Other"]]) {
    await db.query("insert into auth.users(id,email,raw_user_meta_data,encrypted_password) values($1,$2,$3::jsonb,$4)",
      [id,name.toLowerCase()+"@example.invalid",JSON.stringify({display_name:name,role:"admin"}),"fixture_password_hash_never_return"]);
  }
  const files = await listMigrationFiles();
  const apply = async f => db.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
  for (const f of files.filter(f=>Number(f.slice(0,3))<=13)) await apply(f);
  await become(ordinary);
  const created = await rpc("trip_membership","create",{
    id:tripId, name:"Existing trip", place:"Đà Lạt", start:"2026-12-28", end:"2026-12-31",
    budget:1000000, members:[{name:"Ordinary"}], guestNames:["Guest"]
  });
  const guest=created.members[1].id;
  created.events.push({id:"private-event",name:"Cafe",date:created.start,time:"09:00",placeName:"Cafe",place:"Đà Lạt",note:"private_fixture_note"});
  created.expenses.push({id:"expense",name:"Existing expense",date:created.start,amount:1000,payer:ordinary,author:ordinary,people:[ordinary,guest],shares:[300,700],category:"Ăn uống"});
  await rpc("travel","save",created);
  const paid=await rpc("travel","get",{id:tripId});
  paid.payments.push({from:guest,to:ordinary,amount:200});
  await rpc("travel","save",paid);
  const before=await rpc("travel","get",{id:tripId});
  await db.exec("reset role");
  const projectionBefore=(await db.query("select * from vivu.expense_shares where trip_id=$1 order by share_order",[tripId])).rows;
  // No existing user is automatically an admin, including user metadata
  // that claims an admin role. No trip data is touched on migration.
  for (const f of files.filter(f=>Number(f.slice(0,3))>13)) await apply(f);
  assert.equal((await db.query("select count(*)::int n from vivu.admin_users")).rows[0].n,0);
  assert.deepEqual((await db.query("select * from vivu.expense_shares where trip_id=$1 order by share_order",[tripId])).rows,projectionBefore);
  assert.equal((await db.query("select count(*)::int n from public.trips")).rows[0].n,1);
  await become(ordinary);
  assert.deepEqual(await rpc("travel","get",{id:tripId}),before);
  assert.equal(await isAdmin(),false);
  await denied(rpc("vivu_admin","overview"),"42501");
  await denied(rpc("demo_trip","admin_get"),"42501");
  await denied(rpc("feedback","admin_list"),"42501");
  await denied(db.query("insert into vivu.admin_users(user_id) values($1)",[ordinary]),"42501");
  await denied(db.query("select * from vivu.feedback_reports"),"42501");
  const demo=await rpc("demo_trip","get");
  assert.equal(demo.template.members.length,6);
  const own=await rpc("feedback","submit",{requestId:"00000000-0000-4000-8000-000000000304",category:"experience",title:"Useful feedback",message:"The map preview could be clearer."});
  assert.equal(own.status,"new");
  await become(other);
  assert.equal((await rpc("feedback","list")).total,0);
  assert.equal(await rpc("travel","get",{id:tripId}),null);
  await db.exec("reset role");
  await db.query("insert into vivu.admin_users(user_id) values($1)",[admin]);
  await become(admin);
  assert.equal(await isAdmin(),true);
  assert.equal((await rpc("feedback","admin_list")).total,1);
  assert.equal((await rpc("vivu_admin","overview")).trips,1);
  const users=await rpc("vivu_admin","users",{q:"",state:"all",offset:0,limit:20});
  assert.equal(users.total,3);
  assert.ok(!JSON.stringify(users).includes("fixture_password_hash_never_return"));
  const trips=await rpc("vivu_admin","trips",{q:"",state:"all",offset:0,limit:20});
  assert.equal(trips.total,1);
  assert.ok(!JSON.stringify(trips).includes("private_fixture_note"));
  assert.equal(await rpc("travel","get",{id:tripId}),null,"admin does not bypass normal trip membership");
  const settings=await rpc("vivu_admin","settings");
  await rpc("vivu_admin","settings_update",{revision:settings.revision,feedbackEnabled:false,demoTripsEnabled:false});
  await become(ordinary);
  assert.equal(await rpc("demo_trip","get"),null);
  await denied(rpc("demo_trip","clone",{requestId:"00000000-0000-4000-8000-000000000305",start:"2027-01-01",ownerName:"Ordinary",version:demo.version}),"P0002");
  const history=await rpc("feedback","list");
  assert.equal(history.enabled,false);
  assert.equal(history.total,1);
  await denied(rpc("feedback","submit",{requestId:"00000000-0000-4000-8000-000000000306",category:"bug",title:"Another feedback",message:"This should be rejected when disabled."}),"PT423");
  await become(admin);
  assert.equal((await rpc("feedback","admin_set_status",{id:own.id,expectedStatus:"new",status:"completed"})).status,"completed");
  assert.equal((await rpc("demo_trip","admin_get")).template.members.length,6);
  await db.exec("reset role");
  await db.query("delete from vivu.admin_users where user_id=$1",[admin]);
  await become(admin);
  assert.equal(await isAdmin(),false);
  await denied(rpc("vivu_admin","overview"),"42501");
  await denied(rpc("feedback","admin_list"),"42501");
  await denied(rpc("demo_trip","admin_get"),"42501");
  await become(ordinary);
  assert.deepEqual(await rpc("travel","get",{id:tripId}),before);
  assert.equal((await rpc("feedback","list")).items[0].status,"completed");
  console.log("PASS 013 → admin/demo/feedback upgrade preserves private trip and balances; no implicit admins; all RPC and cross-feature flags enforced; role revocation immediate.");
} finally {
  await db.close();
}
