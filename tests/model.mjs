import { test } from "node:test";
import assert from "node:assert/strict";
import { samples, balances, validMoneyExposure } from "../app/model.ts";
test("chia nhóm và thanh toán", () => {
  const t = samples()[0];
  const debts = balances(t);
  assert.deepEqual(
    debts.map((d) => d.amount),
    [300000, 300000, 100000],
  );
  t.payments.push(debts[0]);
  assert.deepEqual(balances(t), debts.slice(1));
});
test("chia lẻ và người trả hộ", () => {
  const t = samples()[0];
  t.expenses = [{ payer: "Lan", people: ["Minh", "An"], amount: 11 }];
  assert.deepEqual(
    balances(t).map((d) => d.amount),
    [6, 5],
  );
});

test("numeric legacy member IDs preserve source order and exact amounts", () => {
  const t = {
    members: [
      { id: "2", name: "Two" },
      { id: "1", name: "One" },
      { id: "3", name: "Three" },
    ],
    expenses: [
      { amount: 1, payer: "2", people: ["3"] },
      { amount: 1, payer: "1", people: ["3"] },
    ],
    payments: [],
  };
  assert.deepEqual(balances(t), [
    { from: "3", to: "2", amount: 1 },
    { from: "3", to: "1", amount: 1 },
  ]);
});

test("safe individual values may overflow a trip sum; legacy debts stay exact in chunks", () => {
  const max = Number.MAX_SAFE_INTEGER;
  const t = {
    members: [{ id: "a" }, { id: "b" }],
    expenses: [
      { amount: max, payer: "a", people: ["b"] },
      { amount: max, payer: "a", people: ["b"] },
    ],
    payments: [],
  };
  assert.equal(validMoneyExposure(t), false);
  assert.deepEqual(balances(t), [
    { from: "b", to: "a", amount: max },
    { from: "b", to: "a", amount: max },
  ]);
  assert.equal(
    validMoneyExposure({
      expenses: [{ amount: max - 1 }],
      payments: [{ amount: 1 }],
    }),
    true,
  );
  assert.equal(
    validMoneyExposure({ expenses: [{ amount: 1.5 }], payments: [] }),
    false,
  );
});
