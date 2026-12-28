import { db } from "../supabase/browser";
import {
  applyPacking,
  parsePacking,
  type PackingAction,
  type PackingItem,
} from "./model";
const REQUEST_TIMEOUT_MS = 15_000;

export class PackingWriteUncertainError extends Error {
  constructor() {
    super("Checklist có thể đã được lưu. Hãy tải lại để kiểm tra trước khi tiếp tục chỉnh sửa.");
  }
}

function requestDeadline() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  return { signal: controller.signal, cancel: () => clearTimeout(timeout) };
}

function verifiedItems(data: unknown) {
  const items = parsePacking(data);
  if (!Array.isArray(data) || data.length !== items.length)
    throw Error("Dữ liệu checklist không hợp lệ.");
  return items;
}

const key = (trip: string, user: string) =>
  "vivu-packing-v1:" + user + ":" + trip;
function readLocal(trip: string, user: string) {
  try {
    return verifiedItems(
      JSON.parse(localStorage.getItem(key(trip, user)) ?? "[]"),
    );
  } catch {
    throw Error("Không thể đọc checklist trên thiết bị.");
  }
}
export async function getPacking(
  trip: string,
  user: string,
): Promise<PackingItem[]> {
  if (!db) return readLocal(trip, user);
  const deadline = requestDeadline();
  try {
    const { data, error } = await db.rpc("packing", {
      p_op: "list",
      p_trip: trip,
      p_payload: {},
    }).abortSignal(deadline.signal);
    if (deadline.signal.aborted)
      throw Error("Tải checklist quá lâu. Hãy thử lại.");
    if (error)
      throw Error("Không thể tải checklist. Kiểm tra kết nối hoặc quyền truy cập.");
    return verifiedItems(data);
  } finally {
    deadline.cancel();
  }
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
  const deadline = requestDeadline();
  try {
    const { data, error, status } = await db.rpc("packing", {
      p_op: op,
      p_trip: trip,
      p_payload: payload,
    }).abortSignal(deadline.signal);
    if (deadline.signal.aborted || status === 0 || status >= 500)
      throw new PackingWriteUncertainError();
    if (error)
      throw Error(
        error.code === "42501"
          ? "Bạn không còn quyền truy cập checklist."
          : "Không thể lưu checklist. Hãy thử lại.",
      );
    try {
      return verifiedItems(data);
    } catch {
      throw new PackingWriteUncertainError();
    }
  } finally {
    deadline.cancel();
  }
}
