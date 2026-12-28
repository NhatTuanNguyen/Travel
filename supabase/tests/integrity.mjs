import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const lan = "00000000-0000-4000-8000-000000000201",
  minh = "00000000-0000-4000-8000-000000000202",
  an = "00000000-0000-4000-8000-000000000203",
  id = "00000000-0000-4000-8000-000000000101",
  bucket = "vivu-trip-photos";
const max = Number.MAX_SAFE_INTEGER;
const photo = (user, n = 1) =>
  id + "/" + user + "_00000000-0000-4000-8000-00000000040" + n + ".jpg";
const sql = (f) =>
  readFile(new URL("../migrations/" + f, import.meta.url), "utf8");
async function setup() {
  const db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
    insert into auth.users values ('${lan}'),('${minh}'),('${an}');
    create schema storage;
    create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon,authenticated;
    grant select,insert,delete,update on storage.objects to anon,authenticated;
    -- Simulate intentionally broad policies that another feature might add.
    create policy unrelated_permissive_all on storage.objects for all to public using(true) with check(true);
    insert into storage.objects(bucket_id,name) values('unrelated-bucket','other.txt');`);
  for (const f of [
    "001_travel.sql",
    "002_legacy_payment_guard.sql",
    "003_relational_shadow.sql",
    "004_rest_operations.sql",
    "005_authorization.sql",
    "006_realtime.sql",
    "007_pose_album.sql",
    "008_packing_checklist.sql",
  ])
    await db.exec(await sql(f));
  return db;
}
const become = async (db, user) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  await db.exec("set role authenticated");
};
const rpc = async (db, op, payload) =>
  (
    await db.query("select public.travel($1,$2::jsonb) as result", [
      op,
      JSON.stringify(payload),
    ])
  ).rows[0].result;
async function create(db) {
  await become(db, lan);
  await rpc(db, "create", {
    id,
    name: "Test",
    place: "Hội An",
    start: "2026-12-28",
    end: "2026-12-30",
    members: [{ name: "Lan" }],
  });
  const invite = await rpc(db, "invite", { id });
  await become(db, minh);
  await rpc(db, "join", { token: invite, name: "Minh" });
  await become(db, lan);
}
const expense = (key, amount) => ({
  id: key,
  name: "Meal",
  date: "2026-12-28",
  amount,
  payer: lan,
  people: [minh],
  author: lan,
  category: "Ăn uống",
});
const change = async (db, f) => {
  const t = await rpc(db, "get", { id });
  f(t);
  return rpc(db, "save", t);
};
let db = await setup();
try {
  await db.exec(await sql("009_integrity_hardening.sql"));
  await create(db);
  const upload = (name) =>
    db.query("insert into storage.objects(bucket_id,name) values($1,$2)", [
      bucket,
      name,
    ]);
  const list = async () =>
    (await db.query("select bucket_id,name from storage.objects order by name"))
      .rows;
  await upload(photo(lan));
  await become(db, minh);
  assert.equal((await list()).filter((r) => r.bucket_id === bucket).length, 1);
  assert.equal(
    (
      await db.query(
        "delete from storage.objects where bucket_id=$1 returning id",
        [bucket],
      )
    ).rows.length,
    0,
  );
  await assert.rejects(upload(photo(lan, 2)), /row-level security/i);
  await upload(photo(minh));
  await become(db, an);
  assert.equal((await list()).filter((r) => r.bucket_id === bucket).length, 0);
  await assert.rejects(upload(photo(an)), /row-level security/i);
  await db.exec("reset role");
  await db.exec("set role anon");
  assert.deepEqual(await list(), [
    { bucket_id: "unrelated-bucket", name: "other.txt" },
  ]);
  await assert.rejects(upload(photo(an, 2)), /row-level security/i);
  await become(db, lan);
  assert.equal(
    (
      await db.query(
        "update storage.objects set name='renamed' where bucket_id=$1 returning id",
        [bucket],
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (
      await db.query(
        "update storage.objects set name='renamed.txt' where bucket_id='unrelated-bucket' returning id",
      )
    ).rows.length,
    1,
  );
  assert.equal(
    (
      await db.query(
        "delete from storage.objects where bucket_id=$1 returning id",
        [bucket],
      )
    ).rows.length,
    2,
  );
  console.log(
    "PASS restrictive photo policies override unrelated broad grants; other buckets unaffected",
  );
  await change(db, (t) => t.expenses.push(expense("huge", max - 1)));
  const old = await rpc(db, "get", { id });
  await assert.rejects(
    change(db, (t) => t.expenses.push(expense("overflow", 2))),
    /Tổng tiền chuyến đi vượt giới hạn/,
  );
  assert.deepEqual(await rpc(db, "get", { id }), old);
  assert.equal(
    Number(
      (await db.query("select count(*) as n from vivu.expenses")).rows[0].n,
    ),
    1,
  );
  await become(db, minh);
  await assert.rejects(
    change(db, (t) => t.payments.push({ from: minh, to: lan, amount: 2 })),
    /Tổng tiền chuyến đi vượt giới hạn/,
  );
  await change(db, (t) => t.payments.push({ from: minh, to: lan, amount: 1 }));
  assert.equal((await rpc(db, "get", { id })).payments.length, 1);
  await assert.rejects(
    change(db, (t) => t.payments.push({ from: minh, to: lan, amount: 1 })),
    /Tổng tiền chuyến đi vượt giới hạn/,
  );
  console.log(
    "PASS exact aggregate limit, safe boundary and rollback of source/projection",
  );
} finally {
  await db.close();
}

db = await setup();
try {
  await create(db);
  await change(db, (t) =>
    t.expenses.push(expense("huge", max), expense("legacy", 1)),
  );
  const before = await rpc(db, "get", { id });
  await db.exec("reset role");
  await assert.rejects(
    db.exec(await sql("009_integrity_hardening.sql")),
    /Tổng tiền chuyến đi vượt giới hạn/,
  );
  await db.exec("rollback");
  await become(db, lan);
  assert.deepEqual(await rpc(db, "get", { id }), before);
  console.log(
    "PASS preflight aborts unsafe historical upgrade without rewriting money",
  );
} finally {
  await db.close();
}
