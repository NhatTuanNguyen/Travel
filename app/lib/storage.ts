import { day, samples, Trip } from "../model";
import { configuration, db } from "./supabase/browser";
import type { TravelOperation } from "./supabase/travel-request";
export { configuration, db };

const storage = "vivu-1";
type TravelResults = {
  list: Trip[];
  preview: { name: string; host: string };
  create: string;
  save: string;
  invite: string;
  join: string;
  revoke: null;
  remove: null;
};
export async function api<Op extends TravelOperation>(
  op: Op,
  payload: unknown = {},
): Promise<TravelResults[Op]> {
  if (!db) throw Error("Supabase chưa được cấu hình.");
  const { data: { session }, error } = await db.auth.getSession();
  if (error || !session?.access_token) throw Error("Cần đăng nhập lại.");
  let res: Response;
  try {
    res = await fetch("/api/travel", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ op, payload }),
      cache: "no-store",
    });
  } catch {
    throw Error("Không thể kết nối máy chủ. Vui lòng thử lại.");
  }
  const result = await res.json().catch(() => null);
  if (!res.ok) throw Error(result?.error || "Máy chủ không thể xử lý yêu cầu.");
  if (!result || !Object.hasOwn(result, "data")) throw Error("Phản hồi máy chủ không hợp lệ.");
  return result.data as TravelResults[Op];
}
export function readDemo(): Trip[] {
  return JSON.parse(localStorage.getItem(storage) ?? "null") ?? samples();
}

export async function persistTrip(trips: Trip[], data: Trip, create = false) {
  if (configuration.mode === "invalid") throw Error(configuration.message);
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
