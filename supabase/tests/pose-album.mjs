import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
const lan = "00000000-0000-4000-8000-000000000201",
  minh = "00000000-0000-4000-8000-000000000202",
  an = "00000000-0000-4000-8000-000000000203",
  id = "00000000-0000-4000-8000-000000000101";
const pathFor = (owner, n) =>
  id + "/" + owner + "_00000000-0000-4000-8000-00000000040" + n + ".jpg";
const bucket = "vivu-trip-photos";
const become = async (user) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  await db.exec("set role authenticated");
};
const rpc = async (op, payload) =>
  (
    await db.query("select public.travel($1,$2::jsonb) as result", [
      op,
      JSON.stringify(payload),
    ])
  ).rows[0].result;
const upload = (name) =>
  db.query("insert into storage.objects(bucket_id,name) values($1,$2)", [
    bucket,
    name,
  ]);
const count = async () =>
  Number(
    (await db.query("select count(*) as n from storage.objects")).rows[0].n,
  );
const remove = async (name) =>
  (
    await db.query(
      "delete from storage.objects where bucket_id=$1 and name=$2 returning name",
      [bucket, name],
    )
  ).rows;
try {
  // Policy-only Storage shim. No real binary data or hosted services.
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
    insert into auth.users values ('${lan}'),('${minh}'),('${an}');
    create schema storage;
    create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon,authenticated;
    grant select on storage.objects to anon;grant select,insert,delete,update on storage.objects to authenticated;`);
  for (const f of [
    "001_travel.sql",
    "002_legacy_payment_guard.sql",
    "003_relational_shadow.sql",
    "004_rest_operations.sql",
    "005_authorization.sql",
    "006_realtime.sql",
    "007_pose_album.sql",
  ])
    await db.exec(
      await readFile(new URL("../migrations/" + f, import.meta.url), "utf8"),
    );
  assert.equal(
    (await db.query("select public from storage.buckets where id=$1", [bucket]))
      .rows[0].public,
    false,
  );
  await become(lan);
  await rpc("create", {
    id,
    name: "Test",
    place: "Hội An",
    start: "2026-12-28",
    end: "2026-12-30",
    members: [{ name: "Lan" }],
  });
  const invite = await rpc("invite", { id });
  await upload(pathFor(lan, 1));
  assert.equal(await count(), 1);
  await assert.rejects(upload(pathFor(minh, 2)), /row-level security/i);
  await assert.rejects(upload("bad/path.jpg"), /row-level security/i);
  await become(an);
  assert.equal(await count(), 0);
  await assert.rejects(upload(pathFor(an, 1)), /row-level security/i);
  await become(minh);
  await rpc("join", { token: invite, name: "Minh" });
  assert.equal(await count(), 1);
  await upload(pathFor(minh, 1));
  assert.equal(await count(), 2);
  assert.deepEqual(await remove(pathFor(lan, 1)), []);
  assert.deepEqual(
    (
      await db.query("update storage.objects set name=$1 returning name", [
        pathFor(minh, 3),
      ])
    ).rows,
    [],
  );
  // UPDATE without a permissive policy affects zero rows (cannot upsert).
  assert.equal(
    (
      await db.query("select name from storage.objects where name=$1", [
        pathFor(minh, 3),
      ])
    ).rows.length,
    0,
  );
  await become(lan);
  await assert.rejects(rpc("delete", { id, version: 1 }), /Album còn ảnh/);
  assert.equal((await rpc("get", { id })).version, 1);
  await rpc("remove", { id, member: minh });
  await become(minh);
  assert.equal(await count(), 0);
  await assert.rejects(upload(pathFor(minh, 4)), /row-level security/i);
  await become(lan);
  assert.equal(await remove(pathFor(minh, 1)).then((r) => r.length), 1);
  assert.equal(await remove(pathFor(lan, 1)).then((r) => r.length), 1);
  await rpc("delete", { id, version: 2 });
  assert.equal(await rpc("get", { id }), null);
  await db.exec("reset role");
  await db.exec("set role anon");
  assert.equal(await count(), 0);
  console.log(
    "PASS Pose album: private bucket, scoped path, member read/upload, outsider/removed denial, owner deletion and empty-album guard",
  );
} finally {
  await db.close();
}
