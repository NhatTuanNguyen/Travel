import type { Trip } from "../model";
import { validCustomShares } from "./expense-split.mjs";
import { ACTIVITY_PLACE_NAME_MAX } from "./activity-location.mjs";
type RecordValue = Record<string, unknown>;
const record = (value: unknown): value is RecordValue =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));
const nonempty = (value: unknown): value is string =>
  typeof value === "string" && Boolean(value.trim());
const validDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
function validTrip(value: unknown): value is Trip {
  if (
    !record(value) ||
    !nonempty(value.id) ||
    !nonempty(value.name) ||
    !nonempty(value.owner) ||
    typeof value.place !== "string" ||
    !validDate(value.start) ||
    !validDate(value.end) ||
    value.end < value.start ||
    Date.parse(value.end) - Date.parse(value.start) > 365 * 86400000 ||
    typeof value.version !== "number" ||
    !Number.isSafeInteger(value.version) ||
    value.version < 0 ||
    !Array.isArray(value.members) ||
    !Array.isArray(value.events) ||
    !Array.isArray(value.expenses) ||
    !Array.isArray(value.payments)
  )
    return false;
  if (
    value.budget != null &&
    (typeof value.budget !== "number" ||
      !Number.isSafeInteger(value.budget) ||
      value.budget < 0)
  )
    return false;
  if (value.cover != null && typeof value.cover !== "string") return false;
  const members = new Set<string>();
  for (const m of value.members) {
    if (
      !record(m) ||
      !nonempty(m.id) ||
      !nonempty(m.name) ||
      members.has(m.id) ||
      (m.removed !== undefined && typeof m.removed !== "boolean")
    )
      return false;
    members.add(m.id);
  }
  if (!value.members.some((m) => m.id === value.owner && !m.removed))
    return false;
  const events = new Set<string>();
  for (const event of value.events) {
    if (
      !record(event) ||
      !nonempty(event.id) ||
      !nonempty(event.name) ||
      !validDate(event.date) ||
      event.date < value.start ||
      event.date > value.end ||
      events.has(event.id) ||
      (event.placeName != null &&
        (typeof event.placeName !== "string" ||
          event.placeName.length > ACTIVITY_PLACE_NAME_MAX)) ||
      !["time", "place", "note"].every((key) => typeof event[key] === "string")
    )
      return false;
    events.add(event.id);
  }
  const expenses = new Set<string>();
  let exposure = BigInt(0);
  for (const expense of value.expenses) {
    if (
      !record(expense) ||
      !nonempty(expense.id) ||
      expenses.has(expense.id) ||
      !nonempty(expense.name) ||
      !validDate(expense.date) ||
      typeof expense.amount !== "number" ||
      !Number.isSafeInteger(expense.amount) ||
      expense.amount < 1 ||
      typeof expense.payer !== "string" ||
      !members.has(expense.payer) ||
      typeof expense.author !== "string" ||
      !members.has(expense.author) ||
      !Array.isArray(expense.people) ||
      !expense.people.length ||
      expense.people.some((p) => typeof p !== "string" || !members.has(p)) ||
      new Set(expense.people).size !== expense.people.length ||
      !validCustomShares(expense.shares, expense.amount, expense.people) ||
      (expense.category !== undefined && typeof expense.category !== "string")
    )
      return false;
    exposure += BigInt(expense.amount);
    expenses.add(expense.id);
  }
  for (const payment of value.payments) {
    if (
      !record(payment) ||
      typeof payment.from !== "string" ||
      typeof payment.to !== "string" ||
      payment.from === payment.to ||
      !members.has(payment.from) ||
      !members.has(payment.to) ||
      typeof payment.amount !== "number" ||
      !Number.isSafeInteger(payment.amount) ||
      payment.amount < 1
    )
      return false;
    exposure += BigInt(payment.amount);
  }
  return exposure <= BigInt(Number.MAX_SAFE_INTEGER);
}
export function parseSavedTrips(raw: string | null): Trip[] | null {
  if (raw === null) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (
      !Array.isArray(data) ||
      !data.every(validTrip) ||
      new Set(data.map((t) => t.id)).size !== data.length
    )
      return null;
    return data;
  } catch {
    return null;
  }
}
export function parseFavoriteIds(raw: string | null): string[] {
  try {
    const data: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(data)
      ? [
          ...new Set(
            data.filter(
              (id): id is string => typeof id === "string" && Boolean(id),
            ),
          ),
        ]
      : [];
  } catch {
    return [];
  }
}
