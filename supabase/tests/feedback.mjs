import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listMigrationFiles } from "../../scripts/migration-files.mjs";

const owner = "00000000-0000-4000-8000-000000000201";
const other = "00000000-0000-4000-8000-000000000202";
const admin = "00000000-0000-4000-8000-000000000203";
const db = new PGlite();

const become = async (user, role = "authenticated") => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  await db.exec(role === "authenticated" ? "set role authenticated" : "set role anon");
};
const rpc = async (op, payload = {}) => (
  await db.query("select public.feedback($1,$2::jsonb) as result", [op, JSON.stringify(payload)])
).rows[0].result;
const sample = (overrides = {}) => ({
  requestId: crypto.randomUUID(),
  category: "bug",
  title: "  Không hiển thị bản đồ  ",
  message: "  Địa điểm không tải được khi bấm vào bản đồ.\nXin kiểm tra lại.  ",
  ...overrides,
});

try {
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
    insert into auth.users values ('${owner}'),('${other}'),('${admin}');
    create schema storage;create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,created_at timestamptz default now());
    alter table storage.objects enable row level security;`);
  for (const file of await listMigrationFiles())
    await db.exec(await readFile(new URL("../migrations/" + file, import.meta.url), "utf8"));
  await db.query("insert into vivu.admin_users(user_id) values ($1)", [admin]);

  await become("", "anon");
  await assert.rejects(rpc("list"), { code: "42501" });
  await assert.rejects(rpc("submit", sample()), { code: "42501" });

  await become(owner);
  assert.deepEqual(await rpc("list"), { enabled: true, items: [], total: 0 });
  await assert.rejects(rpc("admin_list"), { code: "42501" });
  await assert.rejects(rpc("admin_set_status", { id: crypto.randomUUID() }), { code: "42501" });
  await assert.rejects(db.exec("select * from vivu.feedback_reports"), { code: "42501" });
  await assert.rejects(db.exec("update vivu.feedback_reports set status='completed'"), { code: "42501" });
  for (const invalid of [
    { category: "other" }, { title: " x " }, { title: "title\nline" },
    { message: "  " }, { message: "a".repeat(2001) }, { requestId: "invalid" },
  ]) await assert.rejects(rpc("submit", sample(invalid)), { code: "22023" });
  await assert.rejects(rpc("list", { limit: 51 }), { code: "22023" });
  await assert.rejects(rpc("list", { offset: -1 }), { code: "22023" });

  const draft = sample({ userId: other, status: "completed" });
  const item = await rpc("submit", draft);
  assert.equal(item.status, "new");
  assert.equal(item.title, "Không hiển thị bản đồ");
  assert.equal(item.message, draft.message.trim());
  assert.ok(!("reporterId" in item) && !("requestId" in item) && !("statusUpdatedBy" in item));
  assert.deepEqual(await rpc("submit", draft), item);
  await assert.rejects(rpc("submit", { ...draft, message: "Nội dung đã thay đổi." }), { code: "40001" });

  await become(other);
  assert.equal((await rpc("list", { userId: owner })).total, 0);
  const otherItem = await rpc("submit", sample({ requestId: draft.requestId, category: "feature", title: "Gợi ý mới" }));
  assert.notEqual(item.id, otherItem.id); // request ID is scoped to each account
  await assert.rejects(rpc("admin_set_status", { id: item.id, status: "completed", expectedStatus: "new" }), { code: "42501" });

  await become(admin);
  await assert.rejects(db.exec("select * from vivu.feedback_reports"), { code: "42501" });
  assert.equal((await rpc("admin_list")).total, 2);
  const page = await rpc("admin_list", { limit: 1 });
  assert.equal(page.items.length, 1);
  assert.equal(page.total, 2);
  assert.notEqual(page.items[0].id, (await rpc("admin_list", { limit: 1, offset: 1 })).items[0].id);
  const filtered = await rpc("admin_list", { q: "BẢN ĐỒ", category: "bug", status: "new" });
  assert.equal(filtered.total, 1);
  assert.equal(filtered.items[0].reporterId, owner);
  assert.equal(filtered.items[0].id, item.id);
  assert.equal((await rpc("admin_list", { q: "%_' OR 1=1 --" })).total, 0);
  await assert.rejects(rpc("admin_list", { status: "unknown" }), { code: "22023" });
  await assert.rejects(rpc("admin_set_status", { id: item.id, status: "unknown", expectedStatus: "new" }), { code: "22023" });

  let current = "new";
  for (const status of ["reviewing", "in_progress", "completed"]) {
    const next = await rpc("admin_set_status", { id: item.id, status, expectedStatus: current });
    assert.equal(next.status, status);
    assert.deepEqual(await rpc("admin_set_status", { id: item.id, status, expectedStatus: current }), next);
    current = status;
  }
  await assert.rejects(rpc("admin_set_status", { id: item.id, status: "reviewing", expectedStatus: "new" }), { code: "40001" });

  await db.exec("reset role; update vivu.admin_settings set feedback_enabled=false where singleton");
  await become(owner);
  assert.deepEqual((await rpc("list")).items.map(i => i.status), ["completed"]);
  assert.equal((await rpc("list")).enabled, false);
  await assert.rejects(rpc("submit", sample()), { code: "PT423" });
  assert.equal((await rpc("submit", draft)).id, item.id); // uncertain prior submission remains safely retryable
  await become(admin);
  assert.equal((await rpc("admin_list", {status:"completed"})).total, 1);
  await rpc("admin_set_status", { id: item.id, expectedStatus: "completed", status: "reviewing" });
  await db.exec("reset role; update vivu.admin_settings set feedback_enabled=true where singleton");

  await become(owner);
  for (let i=0;i<4;i++) await rpc("submit", sample());
  await assert.rejects(rpc("submit", sample()), { code: "PT429" });
  assert.equal((await rpc("list")).total, 5);
  assert.equal((await rpc("list", { limit: 2 })).items.length, 2);
  // Remove recent-hour contention but keep the daily quota full.
  await db.exec("reset role");
  await db.query("update vivu.feedback_reports set created_at=now()-interval '2 hours' where user_id=$1", [owner]);
  await db.query(`insert into vivu.feedback_reports(user_id,request_id,category,title,message,created_at)
    select $1,gen_random_uuid(),'bug','Daily test','Daily test fixture',now()-interval '2 hours' from generate_series(1,15)`, [owner]);
  await become(owner);
  await assert.rejects(rpc("submit", sample()), { code: "PT429" });
  await become(other);
  assert.equal((await rpc("list")).total, 1);
  await rpc("submit", sample()); // another account has an independent rate budget

  await db.exec("reset role");
  await db.query("delete from auth.users where id=$1", [owner]);
  const remaining = (await db.query("select count(*) as n from vivu.feedback_reports where user_id=$1", [owner])).rows[0].n;
  assert.equal(Number(remaining), 0);
  await db.query("delete from vivu.admin_users where user_id=$1", [admin]);
  await become(admin);
  await assert.rejects(rpc("admin_list"), { code: "42501" });
  console.log("PASS Feedback: anon/ordinary admin denial, no table access, own history privacy, validation, request idempotency, per-user rate quotas, admin search/page/status, disabled flag, revocation and account deletion");
} finally {
  await db.close();
}
