import type { Activity, Expense, Member, Payment } from "../../model";

export type DemoActivity = Omit<Activity, "date" | "placeName"> & {
  day: number;
  placeName: string;
};
export type DemoExpense = Omit<Expense, "date" | "author" | "category"> & {
  day: number;
  category: string;
};
export type DemoTemplate = {
  name: string;
  place: string;
  budget: number;
  members: Member[];
  events: DemoActivity[];
  expenses: DemoExpense[];
  payments: Payment[];
};
export type DemoTemplateRecord = {
  enabled: boolean;
  version: number;
  template: DemoTemplate;
  updatedAt?: string;
  copies?: number;
};

export type CloneRequest = {
  requestId: string;
  start: string;
  version: number;
};
export const demoDays = [1, 2, 3, 4] as const;
export const demoCategories = [
  "Ăn uống",
  "Di chuyển",
  "Lưu trú",
  "Vui chơi",
  "Khác",
] as const;
export const formatDemoMoney = (amount: number) =>
  amount.toLocaleString("vi-VN") + " đ";
