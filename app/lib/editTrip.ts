import type { Trip, Activity, Expense } from "../model";
import { ACTIVITY_PLACE_NAME_MAX } from "./activity-location.mjs";
function field(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}
function requiredName(form: FormData) {
  const name = field(form, "name");
  if (!name) throw Error("Vui lòng nhập tên.");
  return name;
}
export function tripFromForm(
  form: FormData,
  user: string,
  who: string,
  trip?: Trip,
): Trip {
  const budget = Number(form.get("budget"));
  if (!Number.isSafeInteger(budget) || budget < 0)
    throw Error("Ngân sách phải là số nguyên không âm trong giới hạn an toàn.");
  const values = {
    name: requiredName(form),
    place: field(form, "place"),
    start: field(form, "start"),
    end: field(form, "end"),
    cover: field(form, "cover"),
    budget,
  };
  if (trip) return { ...trip, ...values };
  return {
    ...values,
    id: crypto.randomUUID(),
    owner: user,
    members: [{ id: user, name: who }],
    events: [],
    expenses: [],
    payments: [],
    version: 0,
  };
}
export function withActivity(trip: Trip, form: FormData, id?: string): Trip {
  const previous = trip.events.find((e) => e.id === id);
  // Legacy forms/snapshots may lack this optional field. Preserve a previous
  // venue when absent, but allow an explicitly empty input to clear it.
  const placeName = form.has("placeName")
    ? field(form, "placeName")
    : typeof previous?.placeName === "string"
      ? previous.placeName
      : "";
  if (placeName.length > ACTIVITY_PLACE_NAME_MAX)
    throw Error("Tên địa điểm không được dài quá 120 ký tự.");
  const activity: Activity = {
    id: id || crypto.randomUUID(),
    name: requiredName(form),
    date: field(form, "date"),
    time: field(form, "time"),
    ...(placeName || previous?.placeName !== undefined ? { placeName } : {}),
    place: field(form, "place"),
    note: field(form, "note"),
  };
  return {
    ...trip,
    events: [...trip.events.filter((e) => e.id !== id), activity],
  };
}
// Remainder VND is assigned in participant order. A title-only edit must
// not reorder a historical split to the current member display order.
export function expensePeopleOrder(
  original: readonly string[],
  selected: readonly string[],
): string[] {
  const previous = new Set(original),
    keep = new Set(selected);
  return [
    ...original.filter((id) => keep.has(id)),
    ...selected.filter((id) => !previous.has(id)),
  ];
}
export function withExpense(
  trip: Trip,
  form: FormData,
  user: string,
  original?: Expense,
): Trip {
  const amount = Number(form.get("amount"));
  const selected = form.getAll("people").map(String);
  const people = expensePeopleOrder(original?.people ?? [], selected);
  if (!people.length || !Number.isSafeInteger(amount) || amount < 1)
    throw Error("Kiểm tra số tiền và người chia.");
  const expense: Expense = {
    id: original?.id || crypto.randomUUID(),
    name: requiredName(form),
    date: field(form, "date"),
    payer: field(form, "payer"),
    category: field(form, "category"),
    amount,
    people,
    author: original?.author || user,
  };
  return {
    ...trip,
    expenses: [...trip.expenses.filter((e) => e.id !== expense.id), expense],
  };
}
