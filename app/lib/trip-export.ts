import type { Trip, Activity } from "../model";
import { expenseShares } from "./expense-split.mjs";
import { activityLocation } from "./activity-location.mjs";

export const displayDate = (date: string) =>
  date.split("-").reverse().join("/");
export function itineraryGroups(trip: Pick<Trip, "events">) {
  const ordered = [...trip.events].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.time || "99:99").localeCompare(b.time || "99:99") ||
      a.name.localeCompare(b.name, "vi"),
  );
  const byDate = new Map<string, Activity[]>();
  for (const event of ordered) {
    const group = byDate.get(event.date) ?? [];
    group.push(event);
    byDate.set(event.date, group);
  }
  return [...byDate].map(([date, events]) => ({ date, events }));
}
export function itineraryText(trip: Trip) {
  const lines = [
    trip.name,
    trip.place,
    displayDate(trip.start) + " – " + displayDate(trip.end),
    "",
  ];
  for (const day of itineraryGroups(trip)) {
    lines.push(displayDate(day.date));
    for (const event of day.events) {
      lines.push(`• ${event.time || "Chưa chốt giờ"} — ${event.name}`);
      const { name, place } = activityLocation(event);
      if (name) lines.push("  Tên địa điểm: " + name);
      if (place)
        lines.push((name ? "  Địa chỉ / bản đồ: " : "  Địa điểm: ") + place);
      if (event.note) lines.push("  Ghi chú: " + event.note);
    }
    lines.push("");
  }
  if (!trip.events.length) lines.push("Chưa có hoạt động.");
  return lines.join("\n").trimEnd() + "\n";
}
// Prefix spreadsheet formula-like text with an apostrophe before RFC4180
// quoting; numeric amounts are emitted as numbers, not untrusted formulas.
function csvText(input: unknown) {
  const value = String(input ?? "");
  const clean =
    /^[\s\uFEFF]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value)
      ? "'" + value
      : value;
  return '"' + clean.replace(/"/g, '""') + '"';
}
export function expensesCsv(trip: Trip) {
  const name = (id: string) =>
    trip.members.find((m) => m.id === id)?.name ?? id;
  const header = [
    "Ngày",
    "Khoản chi",
    "Danh mục",
    "Số tiền (VND)",
    "Người trả",
    "Người chia",
    "Người ghi",
    "Kiểu chia",
    "Số tiền từng người (VND)",
  ]
    .map(csvText)
    .join(",");
  const rows = [...trip.expenses]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((expense) =>
      [
        csvText(expense.date),
        csvText(expense.name),
        csvText(expense.category || "Khác"),
        typeof expense.amount === "number" &&
        Number.isSafeInteger(expense.amount)
          ? String(expense.amount)
          : csvText(expense.amount),
        csvText(name(expense.payer)),
        csvText(expense.people.map(name).join("; ")),
        csvText(name(expense.author)),
        csvText(expense.shares != null ? "Chia riêng" : "Chia đều"),
        csvText(
          expenseShares(expense)
            .map((amount, i) => name(expense.people[i]) + ": " + amount)
            .join("; "),
        ),
      ].join(","),
    );
  return "\uFEFF" + [header, ...rows].join("\r\n") + "\r\n";
}
export function exportFilename(
  name: string,
  suffix: string,
  extension: "txt" | "csv",
) {
  const slug =
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "vivu-trip";
  return slug + "-" + suffix + "." + extension;
}
