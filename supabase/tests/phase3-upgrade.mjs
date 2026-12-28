import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listMigrationFiles } from "../../scripts/migration-files.mjs";

// Exercise an existing Phase 3 database, not just a fresh full install.
// All data, users, invite links and storage are synthetic, in-memory.
const db = new PGlite();
const owner = "00000000-0000-4000-8000-000000000201";
const member = "00000000-0000-4000-8000-000000000202";
const removed = "00000000-0000-4000-8000-000000000203";
const outsider = "00000000-0000-4000-8000-000000000204";
const trip = "00000000-0000-4000-8000-000000000101";
const other = "00000000-0000-4000-8000-000000000102";
const bucket = "vivu-trip-photos";
const migrations = await listMigrationFiles();
const migrate = async (file) =>
  db.exec(
    await readFile(new URL("../migrations/" + file, import.meta.url), "utf8"),
  );
const become = async (id) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
};
const rows = async (statement, params = []) =>
  (await db.query(statement, params)).rows;
const rpc = async (op, payload) =>
  (
    await rows("select public.travel($1,$2::jsonb) as result", [
      op,
      JSON.stringify(payload),
    ])
  )[0].result;
const create = async (id, name) =>
  rpc("create", {
    id,
    name,
    place: "Hội An",
    start: "2026-12-28",
    end: "2026-12-30",
    budget: 1000000,
    cover: "",
    members: [{ name: "Lan" }],
  });
const getLegacy = async (id) =>
  (await rpc("list", {})).find((t) => t.id === id);

// Compare exact JSON documents and the original normalized data, including
// versions, membership flags, invite timestamps, and each payment occurrence.
const tables = [
  "public.trips",
  "vivu.profiles",
  "vivu.trips",
  "vivu.trip_members",
  "vivu.activities",
  "vivu.expense_categories",
  "vivu.expenses",
  "vivu.expense_shares",
  "vivu.settlements",
  "vivu.trip_invites",
  "vivu.favorite_trips",
];
async function snapshot() {
  await db.exec("reset role");
  const result = {};
  for (const table of tables) {
    result[table] = (
      await rows(
        "select to_jsonb(t) as data from " +
          table +
          " t order by to_jsonb(t)::text",
      )
    ).map((r) => r.data);
  }
  return result;
}
try {
  await db.exec(`
    create role anon;create role authenticated;create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;
    grant execute on function auth.uid() to anon,authenticated;
    insert into auth.users values ('${owner}'),('${member}'),('${removed}'),('${outsider}');
    create schema storage;
    create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;
  `);
  for (const migration of migrations.slice(0, 3)) await migrate(migration);
  await become(owner);
  await create(trip, "Chuyến có dữ liệu Phase 3");
  const oldInvite = await rpc("invite", { id: trip });
  await become(member);
  await rpc("join", { token: oldInvite, name: "Minh" });
  await become(removed);
  await rpc("join", { token: oldInvite, name: "An" });
  let doc = await getLegacy(trip);
  doc.events.push({
    id: "historic-activity",
    name: "Cà phê",
    date: doc.start,
    time: "09:30",
    place: "Hội An",
    note: "Lịch cũ",
  });
  // An older direct API caller might already have supplied an explicit
  // venue in JSON even though the projection/form did not know that field.
  doc.events.push({
    id: "historic-explicit-venue",
    name: "Thăm vườn hoa",
    date: doc.start,
    time: "11:00",
    placeName: "Vườn hoa",
    place: "Đường Bà Triệu",
    note: "",
  });
  doc.expenses.push({
    id: "historic-odd",
    name: "Ăn uống",
    date: doc.start,
    amount: 101,
    payer: owner,
    author: removed,
    people: [member, removed],
    category: "Ăn uống",
  });
  await rpc("save", doc);
  await become(member);
  doc = await getLegacy(trip);
  doc.payments.push(
    { from: member, to: owner, amount: 5 },
    { from: member, to: owner, amount: 5 },
  );
  await rpc("save", doc);
  await become(owner);
  await rpc("remove", { id: trip, member: removed });
  const invite = await rpc("invite", { id: trip });
  const original = await getLegacy(trip);
  await create(other, "Chuyến khác không chia sẻ");
  const expired = await rpc("invite", { id: other });
  await db.exec("reset role");
  await db.query(
    "update public.trips set expires=now()-interval '1 day' where id=$1",
    [other],
  );
  await db.query(
    "insert into vivu.favorite_trips(user_id,trip_id) values($1,$2)",
    [owner, trip],
  );
  const before = await snapshot();
  assert.equal(before["public.trips"].length, 2);
  assert.equal(before["vivu.settlements"].length, 2);
  assert.deepEqual(
    before["vivu.expense_shares"].map((x) => Number(x.amount_vnd)).sort(),
    [50, 51],
  );
  assert.equal(
    before["vivu.trip_members"].find((x) => x.member_key === removed)
      .is_removed,
    true,
  );
  // Note that old invites have unknown created_at; do not invent timestamps.
  assert.ok(
    before["vivu.trip_invites"].some(
      (x) => x.token === oldInvite && x.revoked_at,
    ),
  );

  const preflight = await readFile(
    new URL("../learning/phase3_upgrade_preflight.sql", import.meta.url),
    "utf8",
  );
  for (const migration of migrations.slice(3)) {
    if (migration.startsWith("009")) {
      assert.deepEqual(await rows(preflight), []);
      await db.exec("begin");
      try {
        const unsafe = structuredClone(
          before["public.trips"].find((r) => r.id === other).doc,
        );
        unsafe.expenses = [
          {
            id: "unsafe-a",
            name: "A",
            date: unsafe.start,
            amount: Number.MAX_SAFE_INTEGER,
            payer: owner,
            author: owner,
            people: [owner],
            category: "Khác",
          },
          {
            id: "unsafe-b",
            name: "B",
            date: unsafe.start,
            amount: 1,
            payer: owner,
            author: owner,
            people: [owner],
            category: "Khác",
          },
        ];
        await rows("update public.trips set doc=$1::jsonb where id=$2", [
          JSON.stringify(unsafe),
          other,
        ]);
        assert.deepEqual(await rows(preflight), [
          { trip_id: other, reason: "aggregate exceeds safe integer" },
        ]);
      } finally {
        await db.exec("rollback");
      }
      assert.deepEqual(await snapshot(), before);
      assert.deepEqual(await rows(preflight), []);
      console.log(
        "PASS read-only preflight identifies unsafe totals without changing data",
      );
    }
    await migrate(migration);
    if (migration.startsWith("010_")) {
      // Additive nullable projection: no original location or JSON document
      // is rewritten, and no venue is guessed from old place strings.
      before["vivu.activities"] = before["vivu.activities"].map((row) => ({
        ...row,
        place_name:
          row.activity_key === "historic-explicit-venue" ? "Vườn hoa" : null,
      }));
    }
    assert.deepEqual(
      await snapshot(),
      before,
      migration + " must preserve Phase 3 data",
    );
    console.log("PASS upgrade preserves existing data: " + migration);
  }
  // Active member sees the exact old document and revision but not another trip.
  await become(member);
  assert.deepEqual(await rpc("get", { id: trip }), original);
  assert.equal(await rpc("get", { id: other }), null);
  const signals = await rows(
    "select trip_id,version,signal_id from vivu.trip_sync",
  );
  assert.equal(signals.length, 1);
  assert.equal(signals[0].trip_id, trip);
  assert.equal(signals[0].version, original.version);
  assert.notEqual(signals[0].signal_id, trip);
  // Old revoked/expired invite links stay invalid; the active one remains valid.
  await become(outsider);
  assert.equal(await rpc("get", { id: trip }), null);
  assert.deepEqual(await rows("select * from vivu.trip_sync"), []);
  await assert.rejects(rpc("preview", { token: oldInvite }), /hết hạn|thu hồi/);
  await assert.rejects(rpc("preview", { token: expired }), /hết hạn|thu hồi/);
  assert.equal((await rpc("preview", { token: invite })).name, original.name);
  await become(removed);
  assert.equal(await rpc("get", { id: trip }), null);
  assert.deepEqual(await rows("select * from vivu.trip_sync"), []);
  await assert.rejects(
    rows("select public.packing('list',$1,'{}')", [trip]),
    /không có quyền/,
  );
  const photo =
    trip + "/" + removed + "_00000000-0000-4000-8000-000000000301.jpg";
  await assert.rejects(
    rows("insert into storage.objects(bucket_id,name) values($1,$2)", [
      bucket,
      photo,
    ]),
    /row-level security/,
  );
  console.log(
    "PASS upgrade preserves active access, revoked/expired links, and removed-member denial",
  );

  // The old trip remains writable without altering historical expenses or
  // duplicate payments. New projections, revision and privacy stay correct.
  await become(member);
  doc = await rpc("get", { id: trip });
  doc.events.push({
    id: "post-upgrade",
    name: "Đi bộ",
    date: doc.start,
    time: "",
    placeName: "Hồ Xuân Hương",
    place: "Đường Trần Quốc Toản",
    note: "",
  });
  await rpc("save", doc);
  const saved = await rpc("get", { id: trip });
  assert.equal(saved.version, original.version + 1);
  const venue = saved.events.find((e) => e.id === "post-upgrade");
  assert.equal(venue.placeName, "Hồ Xuân Hương");
  assert.equal(venue.place, "Đường Trần Quốc Toản");
  assert.deepEqual(
    await rows(
      "select place_name,place from vivu.activities where activity_key='post-upgrade'",
    ),
    [{ place_name: "Hồ Xuân Hương", place: "Đường Trần Quốc Toản" }],
  );
  assert.deepEqual(
    await rows(
      "select place_name,place from vivu.activities where activity_key='historic-activity'",
    ),
    [{ place_name: null, place: "Hội An" }],
  );
  assert.deepEqual(
    await rows(
      "select place_name,place from vivu.activities where activity_key='historic-explicit-venue'",
    ),
    [{ place_name: "Vườn hoa", place: "Đường Bà Triệu" }],
  );
  assert.deepEqual(saved.expenses, original.expenses);
  assert.deepEqual(saved.payments, original.payments);
  await assert.rejects(rpc("save", doc), /Dữ liệu đã thay đổi/);
  assert.equal(
    (await rows("select version from vivu.trip_sync"))[0].version,
    saved.version,
  );
  const clear = structuredClone(saved);
  clear.events.find((e) => e.id === "post-upgrade").placeName = "";
  await rpc("save", clear);
  assert.deepEqual(
    await rows(
      "select place_name,place from vivu.activities where activity_key='post-upgrade'",
    ),
    [{ place_name: null, place: "Đường Trần Quốc Toản" }],
  );
  await rows("select public.packing('add',$1,$2::jsonb)", [
    trip,
    JSON.stringify({
      items: [
        {
          id: "00000000-0000-4000-8000-000000000401",
          label: "Hộ chiếu",
          category: "essential",
        },
      ],
    }),
  ]);
  await become(owner);
  assert.deepEqual(
    (await rows("select public.packing('list',$1,'{}') as data", [trip]))[0]
      .data,
    [],
  );
  await db.exec("reset role");
  assert.equal(
    Number(
      (
        await rows(
          "select count(*) as n from vivu.settlements where trip_id=$1",
          [trip],
        )
      )[0].n,
    ),
    2,
  );
  assert.equal(
    Number(
      (
        await rows(
          "select sum(amount_vnd) as n from vivu.expenses where trip_id=$1",
          [trip],
        )
      )[0].n,
    ),
    101,
  );
  console.log(
    "PASS upgraded trip supports versioned edits and private packing without rewriting historical finances",
  );
} finally {
  await db.close();
}
