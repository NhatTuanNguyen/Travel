import { createClient } from "@supabase/supabase-js";
import { day, samples, Trip } from "../model";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const db = url && key ? createClient(url, key) : null;

const storage = "vivu-1";
export async function api(
  op:
    | "invite"
    | "join"
    | "list"
    | "preview"
    | "create"
    | "save"
    | "revoke"
    | "remove",
  payload: unknown = {},
) {
  const session = (await db!.auth.getSession()).data.session;
  const res = await fetch("/api/travel", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + session?.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ op, payload }),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result.data;
}
export function readDemo(): Trip[] {
  return JSON.parse(localStorage.getItem(storage) ?? "null") ?? samples();
}

export async function persistTrip(trips: Trip[], data: Trip, create = false) {
  if (data.end < data.start || data.end > day(365, new Date(data.start)))
    throw Error("Chọn khoảng thời gian từ 1 đến 366 ngày.");
  if (data.events.some((e) => e.date < data.start || e.date > data.end))
    throw Error("Có hoạt động ngoài thời gian chuyến đi.");
  if (db) await api(create ? "create" : "save", data);
  const updated = { ...data, version: data.version + Number(!create) };
  const list = db ? trips : readDemo();
  if (
    !db &&
    !create &&
    list.find((x) => x.id === data.id)?.version !== data.version
  )
    throw Error("Hãy tải lại trang để xem thay đổi.");
  const result = create
    ? [...list, updated]
    : list.map((x) => (x.id === data.id ? updated : x));
  if (!db) localStorage.setItem(storage, JSON.stringify(result));

  return result;
}
