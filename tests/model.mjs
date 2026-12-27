import { test } from "node:test";
import assert from "node:assert/strict";
import { samples, balances } from "../app/model.ts";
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
