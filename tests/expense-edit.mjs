import { test } from "node:test";
import assert from "node:assert/strict";
import { expensePeopleOrder, withExpense } from "../app/lib/editTrip.ts";
import {
  expenseCategories,
  expenseCategoryOptions,
} from "../app/lib/spending.ts";
import { balances, samples } from "../app/model.ts";

test("a title-only edit preserves the historical odd split and raw category", () => {
  const trip = samples()[0];
  const original = {
    ...trip.expenses[0],
    amount: 101,
    payer: "Lan",
    people: ["Minh", "Lan"],
    category: "Phí tham quan",
  };
  trip.expenses = [original];
  const form = new FormData();
  for (const key of ["name", "date", "payer", "category", "amount"])
    form.set(key, original[key]);
  form.set("name", "New title");
  // Form checkbox DOM order can differ from the historical order.
  form.append("people", "Lan");
  form.append("people", "Minh");
  const updated = withExpense(trip, form, "Lan", original);
  assert.deepEqual(balances(trip), [{ from: "Minh", to: "Lan", amount: 51 }]);
  assert.deepEqual(balances(updated), balances(trip));
  assert.deepEqual(updated.expenses[0], { ...original, name: "New title" });
});

test("retained participants keep their relative order; new participants append", () => {
  assert.deepEqual(
    expensePeopleOrder(["Minh", "Lan", "An"], ["Vy", "Lan", "Minh"]),
    ["Minh", "Lan", "Vy"],
  );
  assert.deepEqual(expensePeopleOrder([], ["Lan", "Minh"]), ["Lan", "Minh"]);
  assert.deepEqual(expensePeopleOrder(["Minh", "Lan"], ["Vy"]), ["Vy"]);
});

test("expense category options preserve noncanonical historical values", () => {
  assert.deepEqual(expenseCategoryOptions(undefined), expenseCategories);
  assert.deepEqual(expenseCategoryOptions("Khác"), expenseCategories);
  assert.deepEqual(expenseCategoryOptions("Phí tham quan"), [
    ...expenseCategories,
    "Phí tham quan",
  ]);
  assert.deepEqual(expenseCategoryOptions(""), [...expenseCategories, ""]);
});
