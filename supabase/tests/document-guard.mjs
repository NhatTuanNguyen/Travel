import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listMigrationFiles } from "../../scripts/migration-files.mjs";

const owner = "00000000-0000-4000-8000-000000000201";
const member = "00000000-0000-4000-8000-000000000202";
const outsider = "00000000-0000-4000-8000-000000000203";
const removedTrip = "00000000-0000-4000-8000-000000000103";
const tripId = "00000000-0000-4000-8000-000000000101";
const other = "00000000-0000-4000-8000-000000000102";
const db = new PGlite();
const migrations = await listMigrationFiles();
const guardAt = migrations.findIndex(file => file.endsWith("_trip_document_guard.sql"));
assert.ok(guardAt >= 9);
const migrate = async (file) =>
  db.exec(await readFile(new URL("../migrations/" + file, import.meta.url), "utf8"));
const become = async (id) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
};
const rpc = async (op, payload) => (
  await db.query("select public.travel($1,$2::jsonb) as result",[op,JSON.stringify(payload)])
).rows[0].result;
const get = () => rpc("get", { id: tripId });
const change = async (edit) => {
  const trip = await get();
  edit(trip);
  return rpc("save",trip);
};
const create = (id, extra = {}) => rpc("create", {
  id, name:"Test trip", place:"Hội An", start:"2026-12-28", end:"2026-12-30",
  members:[{ name:"Owner" }], ...extra,
});
const event = (id, extra = {}) => ({
  id, name:"Cafe", date:"2026-12-28", time:"09:30", place:"", note:"",
  ...extra,
});
const expense = (id, extra = {}) => ({
  id, name:"Meal", date:"2026-12-28", amount:100, payer:member,
  author:member, people:[owner], ...extra,
});
const invalid = async (edit) => {
  const before = await get();
  await assert.rejects(change(edit), err => err.code === "22023");
  assert.deepEqual(await get(), before, "A rejected mutation must leave doc/version unchanged");
};
try {
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;
    grant execute on function auth.uid() to anon,authenticated;
    insert into auth.users values ('${owner}'),('${member}'),('${outsider}');
    create schema storage;
    create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;
  `);
  for (const file of migrations.slice(0, guardAt)) await migrate(file);
  await become(owner);
  await create(tripId);
  const invite = await rpc("invite", {id:tripId});
  await become(member);
  await rpc("join", {token:invite,name:"Member"});

  // Owner and active guest can read their trips; a removed member cannot.
  await become(owner);
  await create(removedTrip,{start:"2026-12-29",end:"2026-12-30"});
  const revokedInvite=await rpc("invite",{id:removedTrip});
  await become(member);
  await rpc("join",{token:revokedInvite,name:"Member"});
  await become(owner);
  await rpc("remove",{id:removedTrip,member});
  await become(member);

  // Reproduce the vulnerability BEFORE the guard. Both fields are silently
  // coerced into text by the SQL projection, but the untrusted raw JSON
  // remains in the API response: React cannot render an object as a child.
  const malformed = event("legacy", {name:{unexpected:"object"}, note:["bad note"]});
  await change(t => t.events.push(malformed));
  const legacy = await get();
  assert.deepEqual(legacy.events[0], malformed);
  console.log("PASS reproduced pre-guard direct RPC malformed JSON persistence");
  const preflightSql = await readFile(new URL("../learning/trip_document_preflight.sql", import.meta.url), "utf8");
  await db.exec("reset role");
  const findings = (await db.query(preflightSql)).rows;
  assert.deepEqual(findings.map(row=>row.issue),["events.name","events.note"]);
  assert.ok(findings.every(row=>Number(row.affected_trips)===1 && Number(row.invalid_occurrences)===1));
  assert.ok(findings.every(row=>Object.keys(row).sort().join(",")==="affected_trips,invalid_occurrences,issue"));
  console.log("PASS read-only preflight exposes only aggregate issue counts");

  // Compare every list from the real legacy RPC across the migration.
  const beforeLists = new Map();
  for (const actor of [owner,member,outsider]) {
    await become(actor);
    beforeLists.set(actor,await rpc("list",{}));
  }
  assert.deepEqual(beforeLists.get(owner).map(t=>t.id),[tripId,removedTrip]);
  assert.deepEqual(beforeLists.get(member).map(t=>t.id),[tripId]);
  assert.deepEqual(beforeLists.get(outsider),[]);

  await db.exec("reset role");
  await migrate(migrations[guardAt]);
  for (const actor of [owner,member,outsider]) {
    await become(actor);
    assert.deepEqual(await rpc("list",{}),beforeLists.get(actor));
  }
  console.log("PASS optimized direct RPC list preserves owner/member/removed/outsider results");
  await become(member);
  assert.deepEqual(await get(), legacy, "Installing guard must not rewrite documents");

  // An old malformed field can be repaired or removed without blocking an
  // unrelated valid edit. New invalid values must never be accepted.
  await change(t => t.events.push(event("valid", {placeName:"Cafe Hội An"})));
  assert.deepEqual((await get()).events[0], malformed);
  await change(t => { t.events[0].name = "Recovered name"; });
  assert.deepEqual((await get()).events[0].note, malformed.note);
  await change(t => { t.events[0].note = "Recovered note"; });
  for (const invalidField of [
    {id:12},
    {id:"bad/id"},
    {name:{object:"bad"}},
    {name:123},
    {name:" "},
    {name:"x".repeat(91)},
    {date:"Dec 28 2026"},
    {time:"9:30"},
    {time:"24:00"},
    {place:{x:"bad"}},
    {note:["bad"]},
    {placeName:{"x":"bad"}},
    {placeName:"x".repeat(121)},
  ]) {
    await invalid(t => t.events.push(event("fresh", invalidField)));
  }
  await invalid(t => { t.events[1].name = {bad:true}; });
  await invalid(t => { t.events[1].date = "Dec 28 2026"; });
  await change(t => t.events.push(event("optional", {time:null,note:null,place:null,placeName:null})));
  await db.exec("reset role");
  assert.deepEqual((await db.query(preflightSql)).rows, []);
  await become(member);
  console.log("PASS invalid direct event writes rejected; legacy unchanged fields and optional nulls supported");

  await change(t => t.expenses.push(expense("ok")));
  for (const invalidField of [
    {name:123},
    {date:"Dec 28 2026"},
    {category:{object:"bad"}},
    {category:"x".repeat(81)},
  ]) {
    await invalid(t => t.expenses.push(expense("freshExpense", invalidField)));
  }
  await invalid(t => { t.expenses[0].name = ["bad"]; });
  await invalid(t => { t.expenses[0].category = false; });
  await change(t => {t.expenses[0].name="Updated meal";});
  console.log("PASS direct expense text/date validation");

  // Existing projection PKs remain the authoritative duplicate guard.
  // The migration must not weaken them or mutate data on rejection.
  for (const duplicate of [
    t => t.events.push({...t.events[1]}),
    t => t.expenses.push({...t.expenses[0]}),
    t => { t.expenses[0].people.push(t.expenses[0].people[0]); },
  ]) {
    const before = await get();
    await assert.rejects(change(duplicate), err => err.code === "23505");
    assert.deepEqual(await get(), before);
  }
  console.log("PASS duplicate activity IDs, expense IDs and split members remain rejected");

  await become(owner);
  await invalid(t => {t.name={bad:true};});
  await invalid(t => {t.place=["bad"];});
  await invalid(t => {t.budget="1000";});
  await invalid(t => {t.cover={bad:true};});
  await invalid(t => {t.start="Dec 28 2026";});
  await assert.rejects(create(other,{place:null}), err => err.code === "22023");
  // The legacy create RPC converts name with ->>; this stores a safe string.
  await create(other,{name:123,place:""});
  const created=await rpc("get",{id:other});
  assert.equal(created.name,"123");
  assert.equal(created.budget,null);
  assert.equal(created.cover,null);
  await assert.rejects(db.exec("select vivu.assert_changed_trip_field('{}',null,'name','string')"), /permission denied/);
  console.log("PASS owner trip create/edit validation; helper not executable by clients");
} finally {
  await db.close();
}
