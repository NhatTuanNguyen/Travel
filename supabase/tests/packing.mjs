import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
const lan = "00000000-0000-4000-8000-000000000201",
  minh = "00000000-0000-4000-8000-000000000202",
  an = "00000000-0000-4000-8000-000000000203",
  id = "00000000-0000-4000-8000-000000000101",
  item = "00000000-0000-4000-8000-000000000401";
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
const packing = async (op, payload = {}) =>
  (
    await db.query("select public.packing($1,$2,$3::jsonb) as result", [
      op,
      id,
      JSON.stringify(payload),
    ])
  ).rows[0].result;
try {
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
    insert into auth.users values ('${lan}'),('${minh}'),('${an}');
    create schema storage;
    create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;`);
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
    await db.exec(
      await readFile(new URL("../migrations/" + f, import.meta.url), "utf8"),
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
  const draft = {
    id: item,
    label: "Áo khoác",
    category: "clothing",
    user_id: minh,
    done: true,
  };
  assert.equal((await packing("add", { items: [draft] }))[0].done, false);
  assert.equal(
    (
      await packing("add", {
        items: [
          draft,
          {
            ...draft,
            id: "00000000-0000-4000-8000-000000000402",
            label: "áo khoác",
          },
        ],
      })
    ).length,
    1,
  );
  assert.equal(
    (await packing("toggle", { id: item, done: true }))[0].done,
    true,
  );
  assert.equal((await rpc("get", { id })).version, 0);
  await become(an);
  await assert.rejects(packing("list"), /không có quyền/);
  await become(minh);
  await rpc("join", { token: invite, name: "Minh" });
  assert.deepEqual(await packing("list"), []);
  await assert.rejects(
    packing("toggle", { id: item, done: false }),
    /Không tìm thấy/,
  );
  assert.equal(
    Number(
      (await db.query("select count(*) as n from vivu.packing_items")).rows[0]
        .n,
    ),
    0,
  );
  await packing("add", { items: [{ ...draft, label: "Riêng tư" }] });
  await become(lan);
  assert.equal((await packing("list"))[0].label, "Áo khoác");
  assert.equal((await packing("reset"))[0].done, false);
  assert.equal(
    Number(
      (await db.query("select count(*) as n from vivu.packing_items")).rows[0]
        .n,
    ),
    1,
  );
  await assert.rejects(
    db.exec("update vivu.packing_items set done=true"),
    /permission denied/,
  );
  await rpc("remove", { id, member: minh });
  await become(minh);
  await assert.rejects(packing("list"), /không có quyền/);
  await become(lan);
  assert.deepEqual(await packing("remove", { id: item }), []);
  await rpc("delete", { id, version: 2 });
  await db.exec("reset role");
  assert.equal(
    Number(
      (await db.query("select count(*) as n from vivu.packing_items")).rows[0]
        .n,
    ),
    0,
  );
  console.log(
    "PASS Packing: private across accounts, idempotent seed, toggle/reset, direct writes denied, revoked membership, trip cascade",
  );
} finally {
  await db.close();
}
