import { test } from "node:test";
import assert from "node:assert/strict";
import {
  expensePeopleOrder,
  tripFromForm,
  withExpense,
} from "../app/lib/editTrip.ts";
import {
  expenseCategories,
  expenseCategoryOptions,
  expenseCategoryGroup,
  spendingTotals,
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

test("trip budget accepts safe whole VND and rejects invalid local input", () => {
  const trip = samples()[0];
  const form = new FormData();
  for (const field of ["name", "place", "start", "end", "cover"])
    form.set(field, trip[field] ?? "");
  form.set("budget", String(Number.MAX_SAFE_INTEGER));
  assert.equal(
    tripFromForm(form, "Lan", "Lan", trip).budget,
    Number.MAX_SAFE_INTEGER,
  );
  form.set("budget", "");
  assert.equal(tripFromForm(form, "Lan", "Lan").budget, 0);
  for (const amount of ["-1", "1.5", "9007199254740992", "Infinity", "abc"]) {
    form.set("budget", amount);
    assert.throws(() => tripFromForm(form, "Lan", "Lan"), /Ngân sách/);
  }
});

test("expense groups preserve every preset and fallback safely for historical categories", () => {
  for (const category of expenseCategories)
    assert.equal(expenseCategoryGroup(category), category);
  for (const category of [undefined, "", "Phí tham quan", "all", "__proto__"])
    assert.equal(expenseCategoryGroup(category), "Khác");
  const amounts = [
    ...expenseCategories.map((category) => ({ category, amount: 1 })),
    { category: "Phí tham quan", amount: 2 },
    { amount: 3 },
  ];
  const { totals, total } = spendingTotals(amounts);
  assert.equal(totals["Khác"], 6);
  assert.equal(total, 10);
});
