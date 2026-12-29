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

test("seeded valid mixed splits always settle to zero with no more transfers than source order", () => {
  let seed = 0x012cafe;
  const random = (max) =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % max;
  for (let trial = 0; trial < 120; trial++) {
    const members = Array.from({ length: 2 + random(11) }, (_, i) => ({
      id: "m" + i,
    }));
    const t = { members, expenses: [], payments: [] };
    const expected = new Map(members.map(({ id }) => [id, 0]));
    for (let i = 0, count = 1 + random(12); i < count; i++) {
      const amount = 1 + random(1000),
        payer = members[random(members.length)].id;
      const people = members.filter(() => random(3) !== 0).map((m) => m.id);
      if (!people.length) people.push(payer);
      let remaining = amount;
      const manual = random(2) === 0;
      const shares = manual
        ? people.map((_, index) => {
            const value =
              index === people.length - 1 ? remaining : random(remaining + 1);
            remaining -= value;
            return value;
          })
        : people.map(
            (_, index) =>
              Math.floor(amount / people.length) +
              (index < amount % people.length ? 1 : 0),
          );
      t.expenses.push({ amount, payer, people, ...(manual ? { shares } : {}) });
      expected.set(payer, expected.get(payer) + amount);
      people.forEach((id, index) =>
        expected.set(id, expected.get(id) - shares[index]),
      );
    }
    // An independent source-order greedy counter on the reference net.
    const legacy = [...expected.values()];
    let legacyCount = 0;
    for (let i = 0; i < legacy.length; i++)
      for (let j = 0; j < legacy.length; j++) {
        if (legacy[i] >= 0 || legacy[j] <= 0) continue;
        const value = Math.min(-legacy[i], legacy[j]);
        legacy[i] += value;
        legacy[j] -= value;
        legacyCount++;
      }
    assert.ok(
      legacy.every((n) => n === 0),
      "reference plan balances",
    );
    const plan = balances(t);
    assert.ok(
      plan.length <= legacyCount,
      "optimized count never exceeds source order",
    );
    for (const { from, to, amount } of plan) {
      assert.ok(Number.isSafeInteger(amount) && amount > 0);
      assert.ok(expected.get(from) < 0 && expected.get(to) > 0);
      assert.ok(amount <= -expected.get(from) && amount <= expected.get(to));
      expected.set(from, expected.get(from) + amount);
      expected.set(to, expected.get(to) - amount);
    }
    assert.ok(
      [...expected.values()].every((n) => n === 0),
      "every reference net is exactly zero",
    );
    t.payments.push(...plan);
    assert.deepEqual(balances(t), []);
    assert.ok(memberFinances(t).every((m) => m.net === 0n));
  }
});
