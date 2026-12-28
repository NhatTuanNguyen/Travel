import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listMigrationFiles } from "../../scripts/migration-files.mjs";

const db = new PGlite();
const [c1, c2, d1, d2] = [201, 202, 203, 204].map(
  (n) => "00000000-0000-4000-8000-000000000" + n,
);
const tripId = "00000000-0000-4000-8000-000000000101";
const second = "00000000-0000-4000-8000-000000000102";
const become = async (id) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
};
const rpc = async (op, payload) =>
  (
    await db.query("select public.travel($1,$2::jsonb) as result", [
      op,
      JSON.stringify(payload),
    ])
  ).rows[0].result;
const get = (id = tripId) => rpc("get", { id });
const change = async (edit, id = tripId) => {
  const t = await get(id);
  edit(t);
  return rpc("save", t);
};
const create = (id) =>
  rpc("create", {
    id,
    name: "Fixture",
    place: "Đà Lạt",
    start: "2026-12-28",
    end: "2026-12-29",
    members: [{ name: "Owner" }],
  });
const expense = (id, extra = {}) => ({
  id,
  name: "Meal",
  date: "2026-12-28",
  amount: 101,
  payer: c1,
  author: c1,
  people: [c1, d1],
  ...extra,
});
const shares = async (id) => {
  await db.exec("reset role");
  return (
    await db.query(
      "select expense_key,member_key,amount_vnd::text as amount from vivu.expense_shares where trip_id=$1 order by expense_key,share_order",
      [id],
    )
  ).rows;
};
const invalid = async (edit, id = tripId) => {
  const before = await get(id);
  await assert.rejects(change(edit, id), (e) => e.code === "22023");
  assert.deepEqual(
    await get(id),
    before,
    "Rejected split must not alter the document/version",
  );
};
try {
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
    insert into auth.users values ('${c1}'),('${c2}'),('${d1}'),('${d2}');
    create schema storage;
    create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon,authenticated;
    grant select,insert,delete on storage.objects to authenticated;
  `);
  const files = await listMigrationFiles();
  const index = files.findIndex((f) => f.startsWith("012_"));
  assert.equal(index, 11);
  for (const file of files.slice(0, index))
    await db.exec(
      await readFile(new URL("../migrations/" + file, import.meta.url), "utf8"),
    );
  const migrate = await readFile(
    new URL("../migrations/" + files[index], import.meta.url),
    "utf8",
  );

  await become(c1);
  await create(tripId);
  const invite = await rpc("invite", { id: tripId });
  await become(d1);
  await rpc("join", { token: invite, name: "D1" });
  await become(c1);
  await change((t) => t.expenses.push(expense("legacy")));
  const equalBefore = await shares(tripId);
  assert.deepEqual(
    equalBefore.map((r) => r.amount),
    ["51", "50"],
  );
  await become(c1);
  // Pre-012 arbitrary unknown keys could be persisted by the legacy RPC.
  await change((t) => {
    t.expenses[0].shares = [1, 100];
  });
  const historical = await get();
  await db.exec("reset role");
  await assert.rejects(
    db.transaction((tx) => tx.exec(migrate)),
    (e) => e.code === "22023" && e.message.includes("Historical expenses"),
  );
  assert.deepEqual(await shares(tripId), equalBefore);
  await become(c1);
  assert.deepEqual(await get(), historical);
  // Repair the synthetic record using the OLD contract, then run the migration.
  await change((t) => {
    delete t.expenses[0].shares;
  });
  const baseline = await get();
  await db.exec("reset role");
  await db.exec(migrate);
  assert.deepEqual(await shares(tripId), equalBefore);
  await become(c1);
  assert.deepEqual(await get(), baseline);
  console.log(
    "PASS preflight rejects old unknown shares; migration preserves equal source/projection exactly",
  );

  // Direct legacy RPC must validate the manual amounts before projection.
  for (const bad of [
    [20, 80],
    [101],
    [0, -1],
    [-1, 102],
    [20.5, 80.5],
    ["20", 81],
    { x: 20, y: 81 },
    [0, 0],
    [],
  ])
    await invalid((t) => {
      t.expenses[0].shares = bad;
    });
  await change((t) => {
    t.expenses[0].shares = [0, 101];
  });
  assert.deepEqual(
    (await shares(tripId)).map((r) => r.amount),
    ["0", "101"],
  );
  await become(c1);
  await invalid((t) => {
    delete t.expenses[0].shares;
  });
  await invalid((t) => {
    t.expenses[0].amount = 100;
  });
  const custom = await get();
  await become(d1);
  await assert.rejects(
    change((t) => {
      t.expenses[0].shares = [100, 1];
    }),
    (e) => e.code === "42501",
  );
  assert.deepEqual(await get(), custom);
  await become(c1);
  await change((t) => {
    t.expenses[0].name = "Edited title";
  });
  assert.deepEqual(
    (await shares(tripId)).map((r) => r.amount),
    ["0", "101"],
  );
  await become(c1);
  await change((t) => {
    t.expenses[0].shares = null;
  });
  assert.deepEqual(
    (await shares(tripId)).map((r) => r.amount),
    ["51", "50"],
  );
  await become(c1);
  await assert.rejects(
    db.exec(
      "select vivu.compute_settlement_plan(array['one','two'],array[-1,1]::numeric[],true)",
    ),
    /permission denied/i,
  );
  console.log(
    "PASS exact manual projection including zero, explicit clear, immutable author/authorization, old client omission and invalid data rejected",
  );

  // Four participants; source-order greedy requires three transfers.
  // Exact opposing matches reduce it to two, and the actual authenticated
  // save RPC authorizes precisely these suggestions against the old projection.
  await create(second);
  const token = await rpc("invite", { id: second });
  for (const [actor, name] of [
    [c2, "C2"],
    [d1, "D1"],
    [d2, "D2"],
  ]) {
    await become(actor);
    await rpc("join", { token, name });
  }
  await become(c1);
  await change((t) => {
    t.expenses = [
      expense("forty", { amount: 40, people: [d2, c1], shares: [40, 0] }),
      expense("sixty", { amount: 60, payer: c2, people: [d1], shares: [60] }),
    ];
  }, second);
  await become(d1);
  const before = await get(second);

  await assert.rejects(
    change((t) => t.payments.push({ from: d1, to: c2, amount: 61 }), second),
    /công nợ/,
  );
  await change(
    (t) => t.payments.push({ from: d1, to: c2, amount: 30 }),
    second,
  );
  await assert.rejects(
    rpc("save", { ...before, payments: [{ from: d1, to: c2, amount: 30 }] }),
    (e) => e.code === "40001",
  );
  await change(
    (t) => t.payments.push({ from: d1, to: c2, amount: 30 }),
    second,
  );
  await assert.rejects(
    change((t) => t.payments.push({ from: d1, to: c2, amount: 1 }), second),
    /công nợ/,
  );
  await become(d2);
  await change(
    (t) => t.payments.push({ from: d2, to: c1, amount: 40 }),
    second,
  );
  await db.exec("reset role");
  const totals = await db.query(
    `
    with d as (
      select payer_key as member,amount_vnd::numeric as amount from vivu.expenses where trip_id=$1
      union all select member_key,-amount_vnd::numeric from vivu.expense_shares where trip_id=$1
      union all select from_key,amount_vnd::numeric from vivu.settlements where trip_id=$1
      union all select to_key,-amount_vnd::numeric from vivu.settlements where trip_id=$1
    ) select member,sum(amount)::text as net from d group by member
  `,
    [second],
  );
  assert.ok(
    totals.rows.length === 4 && totals.rows.every((row) => row.net === "0"),
  );
  console.log(
    "PASS optimized two-transfer plan, partial confirmation, stale/repeated/overpay denial, and exact net-zero settlement via real RPC",
  );

  // Migration-first release compatibility: the old equal/source-order app
  // can still confirm its earlier valid plan during rollout.
  const legacyPlanTrip = "00000000-0000-4000-8000-000000000103";
  await become(c1);
  await create(legacyPlanTrip);
  const legacyToken = await rpc("invite", { id: legacyPlanTrip });
  for (const actor of [c2, d1, d2]) {
    await become(actor);
    await rpc("join", { token: legacyToken, name: actor });
  }
  await become(c1);
  await change((t) => {
    t.expenses = [
      expense("forty", { amount: 40, people: [d2] }),
      expense("sixty", { amount: 60, payer: c2, people: [d1] }),
    ];
  }, legacyPlanTrip);
  await become(d1);
  await change(
    (t) => t.payments.push({ from: d1, to: c1, amount: 40 }),
    legacyPlanTrip,
  );
  assert.equal((await get(legacyPlanTrip)).payments[0].amount, 40);
  console.log(
    "PASS migration-first deployment accepts valid pre-release source-order confirmations",
  );

  // Exercise the full can_settle path with 200 nonzero, distinct net balances.
  // This fixture-only insert avoids 199 unrelated join requests; the actual
  // trigger/projection and can_settle functions are used.
  await db.exec("reset role");
  const big = "00000000-0000-4000-8000-000000000104";
  const creditKeys = [
    c1,
    ...Array.from({ length: 99 }, (_, i) => "credit_" + i),
  ];
  const debtorKeys = Array.from({ length: 100 }, (_, i) => "debtor_" + i);
  const owes = debtorKeys.map((_, i) => 1001 + i);
  const total = owes.reduce((a, b) => a + b, 0);
  const credits = [
    ...Array.from({ length: 99 }, (_, i) => i + 1),
    total - 4950,
  ];
  const remaining = [...owes],
    expenses = [];
  for (let i = 0; i < credits.length; i++) {
    let amount = credits[i],
      people = [],
      values = [];
    for (let j = 0; j < remaining.length && amount > 0; j++) {
      if (remaining[j] === 0) continue;
      const portion = Math.min(amount, remaining[j]);
      people.push(debtorKeys[j]);
      values.push(portion);
      remaining[j] -= portion;
      amount -= portion;
    }
    assert.equal(amount, 0);
    expenses.push(
      expense("large_" + i, {
        amount: credits[i],
        payer: creditKeys[i],
        people,
        shares: values,
      }),
    );
  }
  assert.ok(remaining.every((n) => n === 0));
  const doc = {
    id: big,
    name: "Large fixture",
    place: "Đà Lạt",
    owner: c1,
    start: "2026-12-28",
    end: "2026-12-29",
    budget: 0,
    cover: "",
    members: [...creditKeys, ...debtorKeys].map((id) => ({ id, name: id })),
    events: [],
    expenses,
    payments: [],
    version: 0,
  };
  await db.query("insert into public.trips(id,doc) values ($1,$2::jsonb)", [
    big,
    JSON.stringify(doc),
  ]);
  const started = performance.now();
  const result = await db.query(
    "select vivu.can_settle($1,$2,$3,1) as allowed",
    [big, debtorKeys[0], creditKeys[0]],
  );
  const elapsed = performance.now() - started;
  assert.equal(result.rows[0].allowed, true);
  assert.ok(
    elapsed < 10000,
    "Settlement planning must remain bounded for 200 members",
  );
  console.log(
    "PASS 200-member can_settle fixture (" +
      Math.round(elapsed) +
      " ms, both plans)",
  );
} finally {
  await db.close();
}
