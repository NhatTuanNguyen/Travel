import { db } from "../supabase/browser";
import {
  withRequestDeadline,
  READ_DEADLINE_MS,
  WRITE_DEADLINE_MS,
} from "../api/deadline";
import type { CloneRequest, DemoTemplateRecord } from "./model";

export class DemoRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const unknownCopy =
  "Chưa xác nhận được kết quả. Bấm thử lại với cùng yêu cầu để tránh tạo bản sao trùng.";
async function request<T>(user: string, body?: CloneRequest): Promise<T> {
  if (!db) throw new DemoRequestError(503, "Supabase chưa được cấu hình.");
  const {
    data: { session },
    error,
  } = await withRequestDeadline(() => db.auth.getSession());
  if (error || !session?.access_token || session.user.id !== user)
    throw new DemoRequestError(
      401,
      "Phiên đăng nhập đã thay đổi. Vui lòng đăng nhập lại.",
    );
  const response = await withRequestDeadline(
    async (signal) => {
      const res = await fetch("/api/demo-trip", {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + session.access_token,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        cache: "no-store",
        redirect: "error",
        signal,
      });
      const result = await res.json().catch(() => null);
      return { res, result };
    },
    body ? WRITE_DEADLINE_MS : READ_DEADLINE_MS,
  ).catch(() => {
    throw new DemoRequestError(
      503,
      body ? unknownCopy : "Không thể tải chuyến đi mẫu.",
    );
  });
  const { res, result } = response;
  if (!res.ok)
    throw new DemoRequestError(
      res.status,
      body && res.status >= 500
        ? unknownCopy
        : typeof result?.error === "string" && result.error.length <= 300
          ? result.error
          : "Không thể thực hiện yêu cầu.",
    );
  if (!result || !Object.hasOwn(result, "data"))
    throw new DemoRequestError(
      503,
      body ? unknownCopy : "Phản hồi không hợp lệ.",
    );
  return result.data as T;
}
export const getDemoTrip = (user: string) =>
  request<DemoTemplateRecord | null>(user);
export const cloneDemoTrip = (user: string, copy: CloneRequest) =>
  request<string>(user, copy);

// Preserve the request identity through a tab refresh after an uncertain
// write. No itinerary, financial data or account token is stored.
const key = (user: string) => "vivu-demo-copy-" + user;
export function pendingDemoCopy(user: string): CloneRequest | null {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(key(user)) ?? "null");
    if (
      parsed &&
      typeof parsed.requestId === "string" &&
      /^[\da-f-]{36}$/i.test(parsed.requestId) &&
      typeof parsed.start === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.start) &&
      Number.isSafeInteger(parsed.version) &&
      parsed.version >= 0
    )
      return parsed;
  } catch {
    /* Storage may be unavailable. In-memory retry still works. */
  }
  return null;
}
export function rememberDemoCopy(user: string, copy: CloneRequest | null) {
  try {
    if (copy) sessionStorage.setItem(key(user), JSON.stringify(copy));
    else sessionStorage.removeItem(key(user));
  } catch {
    /* Storage may be unavailable. */
  }
}
