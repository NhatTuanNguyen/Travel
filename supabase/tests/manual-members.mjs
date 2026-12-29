import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listMigrationFiles } from "../../scripts/migration-files.mjs";
const owner = "00000000-0000-4000-8000-000000000201",
  member = "00000000-0000-4000-8000-000000000202",
  outsider = "00000000-0000-4000-8000-000000000203",
  tripId = "00000000-0000-4000-8000-000000000101";
const db = new PGlite();
const become = async (id) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
};
const rpc = async (fn, op, payload) =>
  (
    await db.query("select public." + fn + "($1,$2::jsonb) as result", [
      op,
      JSON.stringify(payload),
    ])
  ).rows[0].result;
const travel = (op, payload) => rpc("travel", op, payload);
const membership = (op, payload) => rpc("trip_membership", op, payload);
const get = () => travel("get", { id: tripId });
const denied = (p, code) => assert.rejects(p, (e) => e.code === code);
try {
  await db.exec(`create role anon;create role authenticated;create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
    insert into auth.users values ('${owner}'),('${member}'),('${outsider}');
    create schema storage;create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security; grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;`);
  for (const file of await listMigrationFiles())
    await db.exec(
      await readFile(new URL("../migrations/" + file, import.meta.url), "utf8"),
    );
  await become(owner);
  const created = await membership("create", {
    id: tripId,
    name: "Trip",
    place: "Hội An",
    start: "2026-12-28",
    end: "2026-12-29",
    members: [{ name: "Lan" }],
    guestNames: ["Lan", "Minh"],
  });
  assert.equal(created.version, 0);
  assert.equal(created.members.length, 3);
  assert.equal(created.owner, owner);
  const guest = created.members[1].id,
    spare = created.members[2].id;
  assert.match(guest, /^guest_[0-9a-f-]{36}$/);
  assert.notEqual(guest, spare);
  await denied(
    membership("add", { id: tripId, version: 0, guestNames: [123] }),
    "22023",
  );
  await denied(
    membership("add", { id: tripId, version: 0, guestNames: ["  \t"] }),
    "22023",
  );
  await denied(
    membership("add", {
      id: tripId,
      version: 0,
      guestNames: Array(198).fill("X"),
    }),
    "22023",
  );
  const added = await membership("add", {
    id: tripId,
    version: 0,
    guestNames: ["Thêm"],
  });
  assert.equal(added.version, 1);
  await denied(
    membership("add", { id: tripId, version: 0, guestNames: ["Stale"] }),
    "40001",
  );
  let doc = await get();
  doc.expenses.push({
    id: "expense",
    name: "Meal",
    date: doc.start,
    amount: 1000,
    payer: owner,
    author: owner,
    people: [owner, guest],
    shares: [300, 700],
    category: "Ăn uống",
  });
  await travel("save", doc);
  doc = await get();
  doc.payments.push({ from: guest, to: owner, amount: 200 });
  await travel("save", doc);
  const invite = await travel("invite", { id: tripId });
  const before = await get();
  await become(outsider);
  await denied(
    membership("add", {
      id: tripId,
      version: before.version,
      guestNames: ["No"],
    }),
    "42501",
  );
  assert.deepEqual(
    (await membership("preview", { token: invite })).guests.map((x) => x.id),
    before.members.slice(1).map((x) => x.id),
  );
  await denied(
    membership("join", { token: invite, member: owner, name: "Fake" }),
    "40001",
  );
  await become(member);
  assert.equal(
    await membership("join", {
      token: invite,
      member: guest,
      name: "Actual account",
    }),
    tripId,
  );
  const after = await get();
  assert.equal(after.members[1].id, member);
  assert.equal(after.members[1].name, "Lan");
  assert.equal(after.members.length, before.members.length);
  assert.equal(after.version, before.version + 1);
  assert.deepEqual(after.expenses[0].people, [owner, member]);
  assert.equal(after.expenses[0].amount, 1000);
  assert.deepEqual(after.expenses[0].shares, [300, 700]);
  assert.deepEqual(after.payments, [{ from: member, to: owner, amount: 200 }]);
  assert.equal(JSON.stringify(after).includes(guest), false);
  await denied(
    membership("join", { token: invite, member: spare, name: "Again" }),
    "40001",
  );
  assert.equal(
    await membership("join", { token: invite, name: "Replay" }),
    tripId,
  );
  assert.deepEqual(await get(), after);
  // Migration 012 + 013: allocation and partial settlement retain their exact
  // meaning across account linking. The linked debtor can pay the remainder.
  const projection = (
    await db.query(
      "select member_key,amount_vnd::int amount from vivu.expense_shares where trip_id=$1 order by share_order",
      [tripId],
    )
  ).rows;
  assert.deepEqual(projection, [
    { member_key: owner, amount: 300 },
    { member_key: member, amount: 700 },
  ]);
  const settled = structuredClone(after);
  settled.payments.push({ from: member, to: owner, amount: 501 });
  await denied(travel("save", settled), "23514");
  settled.payments.at(-1).amount = 500;
  await travel("save", settled);
  const netZero = await get();
  assert.deepEqual(netZero.payments, [
    { from: member, to: owner, amount: 200 },
    { from: member, to: owner, amount: 500 },
  ]);
  netZero.payments.push({ from: member, to: owner, amount: 1 });
  await denied(travel("save", netZero), "23514");
  console.log(
    "PASS combined custom allocation, linked partial settlement, overpay/repeat rejection and exact projection",
  );
  await become(outsider);
  await denied(
    membership("join", { token: invite, member: guest, name: "Race loser" }),
    "40001",
  );
  assert.equal(await get(), null);
  assert.equal(
    await membership("join", { token: invite, name: "New account" }),
    tripId,
  );
  await become(owner);
  await travel("remove", { id: tripId, member });
  await denied(membership("preview", { token: invite }), "P0002");
  const newInvite = await travel("invite", { id: tripId });
  await become(member);
  await denied(
    membership("join", { token: newInvite, member: spare, name: "Evade" }),
    "40001",
  );
  assert.equal(
    await membership("join", { token: newInvite, name: "Rejoin" }),
    tripId,
  );
  assert.equal((await get()).members[1].id, member);
  assert.deepEqual((await get()).payments, [
    { from: member, to: owner, amount: 200 },
    { from: member, to: owner, amount: 500 },
  ]);
  await db.exec("reset role");
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from vivu.trip_members where member_key=$1",
        [guest],
      )
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from vivu.expense_shares where member_key=$1",
        [member],
      )
    ).rows[0].n,
    1,
  );
  await db.exec("set role anon");
  await denied(membership("preview", { token: newInvite }), "42501");
  await become(owner);
  const capId = "00000000-0000-4000-8000-000000000102";
  const capTrip = await membership("create", {
    id: capId,
    name: "Cap",
    place: "Hội An",
    start: "2026-12-28",
    end: "2026-12-29",
    members: [{ name: "Lan" }],
    guestNames: Array(199).fill("X"),
  });
  assert.equal(capTrip.members.length, 200);
  const capInvite = await travel("invite", { id: capId });
  await become(outsider);
  await denied(
    travel("join", { token: capInvite, name: "Legacy direct client" }),
    "22023",
  );
  await denied(
    membership("join", { token: capInvite, name: "New client" }),
    "22023",
  );
  await db.exec("reset role");
  await db.query(
    "update vivu.trip_invites set created_at=now()-interval '8 days' where trip_id=$1",
    [capId],
  );
  await db.query(
    "update public.trips set expires=now()-interval '1 minute' where id=$1",
    [capId],
  );
  await become(outsider);
  await denied(membership("preview", { token: capInvite }), "P0002");
  await denied(
    membership("join", { token: capInvite, name: "Expired" }),
    "P0002",
  );
  console.log(
    "PASS owner add/create, strict validation/cap/version, explicit linking, exact history remap, replay/claim conflict, remove/rejoin/revocation and anon denial",
  );
} finally {
  await db.close();
}
