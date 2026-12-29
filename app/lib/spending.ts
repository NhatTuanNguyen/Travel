import type { Expense } from "../model";
export const expenseCategories = [
  "Ăn uống",
  "Di chuyển",
  "Lưu trú",
  "Vui chơi",
  "Khác",
] as const;
export type ExpenseCategory = (typeof expenseCategories)[number];

export function expenseCategoryGroup(category?: string): ExpenseCategory {
  return expenseCategories.find((c) => c === category) ?? "Khác";
}
// Legacy/API categories may not be in the current preset list. Keep the
// original option available so editing an unrelated field cannot reclassify.
export function expenseCategoryOptions(current?: string): readonly string[] {
  return typeof current === "string" &&
    !expenseCategories.some((category) => category === current)
    ? [...expenseCategories, current]
    : expenseCategories;
}
export function spendingTotals(
  expenses: Pick<Expense, "category" | "amount">[],
) {
  const totals = Object.fromEntries(expenseCategories.map((c) => [c, 0]));
  for (const expense of expenses) {
    const category = expenseCategoryGroup(expense.category);
    totals[category] += expense.amount;
  }
  return {
    totals,
    total: expenseCategories.reduce((sum, c) => sum + totals[c], 0),
  };
}
