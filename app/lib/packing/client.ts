import { db } from "../supabase/browser";
import {
  applyPacking,
  parsePacking,
  type PackingAction,
  type PackingItem,
} from "./model";
const key = (trip: string, user: string) =>
  "vivu-packing-v1:" + user + ":" + trip;
function readLocal(trip: string, user: string) {
  try {
    return parsePacking(
      JSON.parse(localStorage.getItem(key(trip, user)) ?? "[]"),
    );
  } catch {
    return [];
  }
}
export async function getPacking(
  trip: string,
  user: string,
): Promise<PackingItem[]> {
  if (!db) return readLocal(trip, user);
  const { data, error } = await db.rpc("packing", {
    p_op: "list",
    p_trip: trip,
    p_payload: {},
  });
  if (error)
    throw Error("Không thể tải checklist. Kiểm tra quyền hoặc migration 008.");
  return parsePacking(data);
}
export async function savePacking(
  trip: string,
  user: string,
  action: PackingAction,
): Promise<PackingItem[]> {
  if (!db) {
    const items = applyPacking(readLocal(trip, user), action);
    try {
      localStorage.setItem(key(trip, user), JSON.stringify(items));
    } catch {
      throw Error("Không thể lưu checklist trên thiết bị.");
    }
    return items;
  }
  const { op, ...payload } = action;
  const { data, error } = await db.rpc("packing", {
    p_op: op,
    p_trip: trip,
    p_payload: payload,
  });
  if (error)
    throw Error(
      error.code === "42501"
        ? "Bạn không còn quyền truy cập checklist."
        : "Không thể lưu checklist. Hãy thử lại.",
    );
  return parsePacking(data);
}
