import test from "node:test";
import assert from "node:assert/strict";
import {
  balances,
  memberFinances,
  samples,
  validMoneyExposure,
} from "../app/model.ts";
import {
  equalShares,
  expenseShares,
  validCustomShares,
} from "../app/lib/expense-split.mjs";
import { withExpense } from "../app/lib/editTrip.ts";
import { expensesCsv } from "../app/lib/trip-export.ts";
import { parseSavedTrips } from "../app/lib/local-cache.ts";

test("manual split accepts zero, exact safe integer amounts, and rejects malformed arrays", () => {
  const people = ["a", "b", "c"];
  assert.deepEqual(equalShares(101, 3), [34, 34, 33]);
  assert.deepEqual(
    equalShares(Number.MAX_SAFE_INTEGER, 2),
    [4503599627370496, 4503599627370495],
  );
  assert.equal(validCustomShares([0, 1, 100], 101, people), true);
  for (const shares of [
    [0, 1],
    [0, 1, 99],
    [0, 1, 100.1],
    [-1, 2, 100],
    ["0", 1, 100],
    {},
    [0, 1, Number.MAX_SAFE_INTEGER],
  ]) {
    assert.equal(validCustomShares(shares, 101, people), false);
  }
  assert.equal(validCustomShares(null, 101, people), true);
  assert.deepEqual(
    expenseShares({ amount: 101, people, shares: [0, 1, 100] }),
    [0, 1, 100],
  );
  assert.throws(
    () => expenseShares({ amount: 101, people, shares: [1, 100] }),
    /không hợp lệ/,
  );
});

test("manual form editing preserves shares by member, permits switching to equal, validates exact sum", () => {
  const trip = samples()[0];
  const initial = {
    ...trip.expenses[0],
    amount: 100,
    people: ["Minh", "Lan"],
    shares: [70, 30],
  };
  trip.expenses = [initial];
  const form = new FormData();
  for (const key of ["name", "date", "payer", "category", "amount"])
    form.set(key, initial[key]);
  form.append("people", "Lan");
  form.append("people", "Minh");
  form.set("name", "Tên mới");
  // A legacy form without mode cannot silently discard shares.
  assert.deepEqual(
    withExpense(trip, form, "Lan", initial).expenses[0].shares,
    [70, 30],
  );
  form.set("splitMode", "custom");
  form.set("share:Lan", "40");
  form.set("share:Minh", "60");
  let updated = withExpense(trip, form, "Lan", initial);
  assert.deepEqual(updated.expenses[0].people, ["Minh", "Lan"]);
  assert.deepEqual(updated.expenses[0].shares, [60, 40]);
  form.set("share:Lan", "41");
  assert.throws(() => withExpense(trip, form, "Lan", initial), /Tổng tiền/);
  form.set("share:Lan", "");
  assert.throws(() => withExpense(trip, form, "Lan", initial), /Tổng tiền/);
  form.set("splitMode", "equal");
  updated = withExpense(trip, form, "Lan", initial);
  assert.equal(updated.expenses[0].shares, null);
  assert.deepEqual(expenseShares(updated.expenses[0]), [50, 50]);
});

test("member summaries and suggested transfers use manual amounts and settle exactly", () => {
  const t = samples()[0];
  t.members = [
    { id: "c1", name: "C1" },
    { id: "c2", name: "C2" },
    { id: "d1", name: "D1" },
    { id: "d2", name: "D2" },
  ];
  t.expenses = [
    {
      id: "e1",
      name: "Meal",
      amount: 40,
      payer: "c1",
      people: ["d2", "c1"],
      shares: [40, 0],
      author: "c1",
      date: t.start,
    },
    {
      id: "e2",
      name: "Taxi",
      amount: 60,
      payer: "c2",
      people: ["d1"],
      shares: [60],
      author: "c1",
      date: t.start,
    },
  ];
  const summaries = memberFinances(t);
  assert.deepEqual(
    summaries.map((m) => m.net),
    [40n, 60n, -60n, -40n],
  );
  assert.equal(summaries[0].paid, 40n);
  assert.equal(summaries[2].share, 60n);
  // Source-order plan requires three transfers. Exact opposing balances need two.
  assert.deepEqual(balances(t), [
    { from: "d1", to: "c2", amount: 60 },
    { from: "d2", to: "c1", amount: 40 },
  ]);
  assert.equal(validMoneyExposure(t), true);
  t.payments.push({ from: "d1", to: "c2", amount: 30 });
  assert.deepEqual(
    memberFinances(t).map((m) => m.net),
    [40n, 30n, -30n, -40n],
  );
  assert.equal(memberFinances(t).find((m) => m.id === "d1").sent, 30n);
  assert.equal(memberFinances(t).find((m) => m.id === "c2").received, 30n);
  t.payments.push(...balances(t));
  assert.deepEqual(balances(t), []);
  assert.ok(memberFinances(t).every((m) => m.net === 0n));
});

test("manual splits survive demo persistence and export exact integer shares", () => {
  const t = samples()[0];
  t.expenses[0].shares = [100000, 200000, 300000];
  assert.deepEqual(parseSavedTrips(JSON.stringify([t])), [t]);
  const csv = expensesCsv(t);
  assert.match(csv, /"Chia riêng","Lan: 100000; Minh: 200000; Vy: 300000"/);
  t.expenses[0].shares = [1, 2, 3];
  assert.equal(parseSavedTrips(JSON.stringify([t])), null);
  assert.equal(validMoneyExposure(t), false);
});
