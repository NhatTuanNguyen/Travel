import type { Trip } from "../model";
export const money = (n: number | bigint) => n.toLocaleString("vi-VN") + " ₫";
export const date = (s: string) => s.split("-").reverse().join("/");
export const active = (t: Trip) => t.members.filter((m) => !m.removed);
export const statusOf = (t: Trip, today: string) =>
  t.start > today ? 1 : t.end < today ? 2 : 0;

export function orderTrips(trips: Trip[], today: string) {
  const status = (x: Trip) => statusOf(x, today);
  return [...trips].sort(
    (a, b) =>
      status(a) - status(b) ||
      (status(a) === 2
        ? b.end.localeCompare(a.end)
        : a.start.localeCompare(b.start)),
  );
}
