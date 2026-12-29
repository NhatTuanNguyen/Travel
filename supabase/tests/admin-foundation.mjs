import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listMigrationFiles } from "../../scripts/migration-files.mjs";

const admin = "00000000-0000-4000-8000-000000000299",
  user = "00000000-0000-4000-8000-000000000201",
  outsider = "00000000-0000-4000-8000-000000000203",
  trip = "00000000-0000-4000-8000-000000000101";
const db = new PGlite();
const become = async (id, role = "authenticated") => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role " + role);
};
const sqlResult = async (sql, args = []) =>
  (await db.query(sql, args)).rows[0].result;
const rpc = (op, payload = {}) =>
  sqlResult("select public.vivu_admin($1,$2::jsonb) as result", [
    op,
    JSON.stringify(payload),
  ]);
const travel = (op, payload) =>
  sqlResult("select public.travel($1,$2::jsonb) as result", [
    op,
    JSON.stringify(payload),
  ]);
const allowed = () => sqlResult("select public.is_vivu_admin() as result");
const flag = (key) =>
  sqlResult("select public.vivu_feature_enabled($1) as result", [key]);
const denied = (call, code) => assert.rejects(call, (e) => e.code === code);
const page = (q = "", state = "all", offset = 0, limit = 20) => ({
  q,
  state,
  offset,
  limit,
});
try {
  await db.exec(`create role anon; create role authenticated;create schema auth;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb, encrypted_password text,created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
    create schema storage;create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;`);
  for (const [id, email, name, meta] of [
    [admin, "admin@example.invalid", "Admin", {}],
    [user, "lan@example.invalid", "Lan", { role: "admin", isAdmin: true }],
    [outsider, "out@example.invalid", "Outsider", {}],
  ])
    await db.query(
      "insert into auth.users(id,email,raw_user_meta_data,encrypted_password) values($1,$2,$3::jsonb,'SYNTHETIC-SECRET-HASH')",
      [id, email, JSON.stringify({ display_name: name, ...meta })],
    );
  const files = await listMigrationFiles();
  for (const file of files.filter(file => Number(file.slice(0,3)) <= 16))
    await db.exec(
      await readFile(new URL("../migrations/" + file, import.meta.url), "utf8"),
    );

  // The migration bootstraps no privileged account, even with spoofed user metadata.
  assert.equal(
    (await db.query("select count(*)::int as n from vivu.admin_users")).rows[0]
      .n,
    0,
  );
  await become(user);
  assert.equal(await allowed(), false);
  await denied(rpc("overview"), "42501");
  await denied(
    rpc("settings_update", {
      feedbackEnabled: false,
      demoTripsEnabled: false,
      revision: 0,
    }),
    "42501",
  );
  await denied(
    db.query("insert into vivu.admin_users(user_id) values ($1)", [user]),
    "42501",
  );
  assert.equal(await flag("demo_trips_enabled"), true);
  assert.equal(await flag("password"), false);
  await become("", "anon");
  await denied(allowed(), "42501");
  await denied(rpc("overview"), "42501");
  await denied(flag("feedback_enabled"), "42501");

  await become(user);
  await travel("create", {
    id: trip,
    name: "PRIVATE-TRIP-METADATA",
    place: "Đà Lạt",
    start: "2027-01-01",
    end: "2027-01-04",
    budget: 0,
    cover: "",
    members: [{ name: "Lan" }],
  });
  const original = await travel("get", { id: trip });
  await travel("save", {
    ...original,
    events: [
      {
        id: "private",
        name: "Sensitive activity",
        date: original.start,
        time: "09:00",
        place: "Hidden place",
        note: "PRIVATE-NOTE",
      },
    ],
  });
  const saved = await travel("get", { id: trip });
  await db.exec("reset role");
  await db.query("insert into vivu.admin_users(user_id) values ($1)", [admin]);
  await become(admin);
  assert.equal(await allowed(), true);
  await denied(db.query("select * from vivu.admin_users"), "42501");
  await denied(db.query("select public.require_vivu_admin()"), "42501");
  const overview = await rpc("overview");
  assert.equal(overview.users, 3);
  assert.equal(overview.trips, 1);
  assert.equal(overview.features.itinerary, 1);
  assert.equal(overview.features.expenses, 0);
  assert.equal(overview.members, 1);
  const users = await rpc("users", page("lan"));
  assert.equal(users.total, 1);
  assert.equal(users.items[0].email, "lan@example.invalid");
  assert.equal(users.items[0].isAdmin, false);
  assert.equal(users.items[0].tripCount, 1);
  assert.equal(users.items[0].revision, 0);
  assert.ok(!JSON.stringify(users).includes("SYNTHETIC-SECRET-HASH"));
  assert.equal((await rpc("users", page("", "all", 0, 1))).items.length, 1);
  assert.equal((await rpc("users", page("", "all", 1, 1))).items.length, 1);
  await denied(rpc("users", page("", "all", 0, 51)), "22023");
  await denied(rpc("users", page("", "all", -1, 20)), "22023");
  const trips = await rpc("trips", page("Đà Lạt"));
  assert.equal(trips.total, 1);
  assert.equal(trips.items[0].activityCount, 1);
  assert.equal(trips.items[0].name, "PRIVATE-TRIP-METADATA");
  assert.ok(!JSON.stringify(trips).includes("PRIVATE-NOTE"));
  assert.ok(!JSON.stringify(trips).includes("Sensitive activity"));
  // Admin support privilege is not travel membership.
  const inaccessible = await travel("get", { id: trip });
  assert.equal(inaccessible, null);
  assert.deepEqual(await travel("list", {}), []);

  const review = { id: user, state: "follow_up", note: "Support", revision: 0 };
  assert.equal((await rpc("review_user", review)).revision, 1);
  await denied(rpc("review_user", review), "40001");
  await denied(
    rpc("review_user", { ...review, revision: 1, note: "x".repeat(501) }),
    "22023",
  );
  assert.equal((await rpc("users", page("", "follow_up"))).total, 1);
  assert.equal(
    (
      await rpc("review_trip", {
        id: trip,
        state: "resolved",
        note: "Checked",
        revision: 0,
      })
    ).revision,
    1,
  );
  assert.equal(
    (await rpc("trips", page("", "resolved"))).items[0].note,
    "Checked",
  );

  const settings = await rpc("settings");
  assert.equal(settings.feedbackEnabled, true);
  assert.equal(settings.revision, 0);
  assert.equal(
    (
      await rpc("settings_update", {
        ...settings,
        feedbackEnabled: false,
        demoTripsEnabled: false,
      })
    ).revision,
    1,
  );
  await denied(rpc("settings_update", settings), "40001");
  assert.equal((await rpc("audit")).length, 3);
  // Upgrade an existing installation with old history. Retiring the feature
  // preserves every historical record, removes the RPC, and stops new writes.
  await db.exec("reset role");
  const oldAudit = (await db.query("select * from vivu.admin_audit order by id")).rows;
  for (const file of files.filter(file => Number(file.slice(0,3)) > 16))
    await db.exec(await readFile(new URL("../migrations/" + file, import.meta.url), "utf8"));
  await become(admin);
  await denied(rpc("audit"), "22023");
  await denied(db.query("select * from vivu.admin_audit"), "42501");
  const retainedSettings = await rpc("settings");
  assert.equal(retainedSettings.feedbackEnabled, false);
  assert.equal(retainedSettings.revision, 1);
  const recheck = await rpc("review_user", {...review, revision: 1});
  assert.equal(recheck.revision, 2);
  assert.equal((await rpc("settings_update", retainedSettings)).revision, 2);
  await db.exec("reset role");
  assert.deepEqual((await db.query("select * from vivu.admin_audit order by id")).rows, oldAudit);

  await become(user);
  assert.equal(await flag("feedback_enabled"), false);
  assert.equal(await flag("demo_trips_enabled"), false);
  // Admin reviews did not change the user-owned source trip or access.
  assert.deepEqual(await travel("get", { id: trip }), saved);
  await denied(rpc("users", page()), "42501");

  // Role revocation applies to existing sessions instantly, not on token refresh.
  await db.exec("reset role");
  await db.query("delete from vivu.admin_users where user_id=$1", [admin]);
  await become(admin);
  assert.equal(await allowed(), false);
  await denied(rpc("overview"), "42501");
  await denied(
    rpc("review_trip", { id: trip, state: "normal", note: "", revision: 1 }),
    "42501",
  );
  console.log(
    "Admin foundation: grant/revoke, role spoofing, RLS, private data, aggregate stats, review concurrency, flags and audit retirement passed",
  );
} finally {
  await db.close();
}
