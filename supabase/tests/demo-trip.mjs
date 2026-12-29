import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { listMigrationFiles } from "../../scripts/migration-files.mjs";
const admin = "00000000-0000-4000-8000-000000000201";
const owner = "00000000-0000-4000-8000-000000000202";
const other = "00000000-0000-4000-8000-000000000203";
const db = new PGlite();
async function asUser(id) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec(id ? "set role authenticated" : "set role anon");
}
const rpc = async (op, payload = {}) =>
  (
    await db.query("select public.demo_trip($1,$2::jsonb) as result", [
      op,
      JSON.stringify(payload),
    ])
  ).rows[0].result;
const travel = async (op, payload = {}) =>
  (
    await db.query("select public.travel($1,$2::jsonb) as result", [
      op,
      JSON.stringify(payload),
    ])
  ).rows[0].result;
const denied = (p, code) => assert.rejects(p, (e) => e.code === code);
try {
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);" +
      "create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;" +
      "grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;" +
      "create schema storage;create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);" +
      "create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));" +
      "alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert,delete on storage.objects to authenticated;",
  );
  for (const id of [admin, owner, other])
    await db.query("insert into auth.users values($1)", [id]);
  for (const file of await listMigrationFiles())
    await db.exec(
      await readFile(new URL("../migrations/" + file, import.meta.url), "utf8"),
    );
  await db.query("insert into vivu.admin_users(user_id) values($1)", [admin]);

  await asUser("");
  await denied(rpc("get"), "42501");
  await denied(rpc("admin_get"), "42501");
  await asUser(owner);
  await denied(db.query("select * from vivu.demo_trip_templates"), "42501");
  await denied(db.query("select * from vivu.demo_trip_copies"), "42501");
  const source = await rpc("get");
  assert.equal(source.enabled, true);
  assert.equal(source.template.members.length, 6);
  assert.equal(
    new Set(source.template.events.map((event) => event.day)).size,
    4,
  );
  assert.equal(
    source.template.expenses.reduce((n, e) => n + e.amount, 0),
    19410000,
  );
  assert.ok(source.template.expenses.some((e) => e.shares?.length));
  assert.equal(source.template.payments.length, 2);
  await denied(rpc("admin_get"), "42501");
  await denied(rpc("admin_update", source), "42501");

  const request = {
    requestId: "00000000-0000-4000-8000-000000000101",
    start: "2027-02-18",
    ownerName: "Người dùng A",
    version: source.version,
  };
  const copyId = await rpc("clone", request);
  assert.equal(await rpc("clone", request), copyId);
  const first = await travel("get", { id: copyId });
  assert.equal(first.owner, owner);
  assert.equal(first.members[0].name, request.ownerName);
  assert.equal(first.members.length, 6);
  for (const m of first.members.slice(1))
    assert.match(m.id, /^guest_[a-f0-9-]{36}$/);
  assert.equal(first.start, "2027-02-18");
  assert.equal(first.end, "2027-02-21");
  assert.ok(
    first.events.every((e) => e.date >= first.start && e.date <= first.end),
  );
  assert.ok(
    first.expenses.every((e) => e.date >= first.start && e.date <= first.end),
  );
  assert.ok(first.expenses.every((e) => e.author === owner));
  const memberIds = new Set(first.members.map((m) => m.id));
  assert.ok(
    first.expenses.every(
      (e) => memberIds.has(e.payer) && e.people.every((p) => memberIds.has(p)),
    ),
  );
  assert.ok(
    first.payments.every((p) => memberIds.has(p.from) && memberIds.has(p.to)),
  );
  assert.deepEqual(
    first.expenses.find((e) => e.shares)?.shares,
    source.template.expenses.find((e) => e.shares)?.shares,
  );
  assert.equal(
    first.expenses.reduce((n, e) => n + e.amount, 0),
    19410000,
  );
  assert.equal(first.payments.length, 2);
  assert.equal((await travel("list")).length, 1);

  await asUser(other);
  assert.equal(await travel("get", { id: copyId }), null);
  const otherId = await rpc("clone", { ...request, ownerName: "Người dùng B" });
  assert.notEqual(otherId, copyId);
  const second = await travel("get", { id: otherId });
  assert.equal(second.owner, other);
  assert.ok(second.members.every((m) => !memberIds.has(m.id)));
  assert.ok(
    second.events.every((e) => !first.events.some((f) => f.id === e.id)),
  );
  assert.ok(
    second.expenses.every((e) => !first.expenses.some((f) => f.id === e.id)),
  );
  assert.equal(await rpc("clone", request), otherId);

  await asUser(owner);
  first.name = "Chuyến riêng của tôi";
  assert.equal(await travel("save", first), copyId);
  assert.equal((await travel("get", { id: copyId })).name, first.name);
  assert.deepEqual(await rpc("get"), source);

  await asUser(admin);
  const original = await rpc("admin_get");
  const edit = {
    version: original.version,
    enabled: false,
    template: { ...original.template, name: "Mẫu đã chỉnh" },
  };
  const invalid = structuredClone(edit);
  invalid.template.expenses[0].payer = "foreign";
  await denied(rpc("admin_update", invalid), "22023");
  const wrongSplit = structuredClone(edit);
  wrongSplit.template.expenses.find((e) => e.shares).shares = [1, 2];
  await denied(rpc("admin_update", wrongSplit), "22023");
  const wrongPayment = structuredClone(edit);
  wrongPayment.template.payments[0].amount = 9999999;
  await denied(rpc("admin_update", wrongPayment), "22023");
  const disabled = await rpc("admin_update", edit);
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.version, original.version + 1);
  await denied(rpc("admin_update", edit), "40001");

  await asUser(owner);
  assert.equal(await rpc("get"), null);
  // Existing committed request still resolves after disable; no duplicate.
  assert.equal(await rpc("clone", request), copyId);
  await denied(
    rpc("clone", { ...request, requestId: crypto.randomUUID() }),
    "P0002",
  );
  await asUser(admin);
  const enabled = await rpc("admin_update", {
    version: disabled.version,
    enabled: true,
    template: disabled.template,
  });
  await asUser(owner);
  assert.equal((await rpc("get")).template.name, "Mẫu đã chỉnh");
  assert.equal((await travel("get", { id: copyId })).name, first.name);
  await denied(
    rpc("clone", { ...request, requestId: crypto.randomUUID() }),
    "40001",
  );
  const revised = await rpc("clone", {
    ...request,
    version: enabled.version,
    requestId: crypto.randomUUID(),
  });
  assert.equal((await travel("get", { id: revised })).name, "Mẫu đã chỉnh");
  await db.exec("reset role");
  await db.exec("update vivu.admin_settings set demo_trips_enabled=false");
  await asUser(owner);
  assert.equal(await rpc("get"), null);
  await denied(
    rpc("clone", {
      ...request,
      version: enabled.version,
      requestId: crypto.randomUUID(),
    }),
    "P0002",
  );
  await asUser(admin);
  assert.equal((await rpc("admin_get")).enabled, true);
  await db.exec("reset role");
  const projection = await db.query(
    "select count(*)::int as n from vivu.trip_members where trip_id=$1",
    [copyId],
  );
  assert.equal(projection.rows[0].n, 6);
  const invites = await db.query(
    "select invite from public.trips where id=$1",
    [copyId],
  );
  assert.equal(invites.rows[0].invite, null);
  console.log(
    "Demo trip: authorization, validation, idempotent clone, detached IDs, date shift, custom shares, payments and isolation passed",
  );
} finally {
  await db.close();
}
