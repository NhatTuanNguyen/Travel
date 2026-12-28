import type { Expense } from "../model";
export const expenseCategories=["Ăn uống","Di chuyển","Lưu trú","Vui chơi","Khác"] as const;
export function spendingTotals(expenses:Pick<Expense,"category"|"amount">[]){
  const totals=Object.fromEntries(expenseCategories.map(c=>[c,0]));
  for(const expense of expenses){
    const category=expenseCategories.find(c=>c===expense.category)??"Khác";
    totals[category]+=expense.amount;
  }
  return {totals,total:expenseCategories.reduce((sum,c)=>sum+totals[c],0)};
}
