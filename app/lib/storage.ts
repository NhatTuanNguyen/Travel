import { day, samples, type Trip, validMoneyExposure } from "../model";
import { configuration, db } from "./supabase/browser";
import { tripMutation } from "./api/mutation";
import { versionEtag } from "./api/snapshot";
import {
  withRequestDeadline,
  RequestDeadlineError,
  READ_DEADLINE_MS,
  WRITE_DEADLINE_MS,
} from "./api/deadline";
import { parseSavedTrips } from "./local-cache";
import type { TravelOperation } from "./supabase/travel-request";
export { configuration, db };

export const DEMO_STORAGE_KEY = "vivu-1";
const storage = DEMO_STORAGE_KEY;
export type InvitePreview = { name: string; host: string; alreadyMember?: boolean; guests?: { id:string; name:string }[] };
type TravelResults = {
  list: Trip[];
  preview: InvitePreview;
  create: string;
  save: string;
  invite: string;
  join: string;
  revoke: null;
  remove: null;
};
export class ApiRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const UNCERTAIN_MUTATION =
  "Chưa xác nhận được kết quả lưu. Thao tác có thể đã thành công. Vui lòng kiểm tra dữ liệu trước khi thử lại.";
async function requestApi<T>(
  expectedUser: string,
  path: string,
  method = "GET",
  body?: unknown,
  version?: number,
  cached?: { version: number; value: T },
): Promise<T> {
  if (!db) throw Error("Supabase chưa được cấu hình.");
  const {
    data: { session },
    error,
  } = await withRequestDeadline(() => db.auth.getSession()).catch((error) => {
    if (error instanceof RequestDeadlineError)
      throw new ApiRequestError(
        503,
        "Dịch vụ đăng nhập phản hồi quá lâu. Vui lòng thử lại.",
      );
    throw error;
  });
  if (
    error &&
    (error.status === undefined ||
      error.status === 0 ||
      error.status >= 500 ||
      error.status === 429)
  )
    throw new ApiRequestError(503, "Không thể kết nối dịch vụ đăng nhập.");
  if (error || !session?.access_token)
    throw new ApiRequestError(401, "Cần đăng nhập lại.");
  // Never pair an earlier verified account/cache with a new account's token.
  if (!expectedUser || session.user.id !== expectedUser)
    throw new ApiRequestError(
      401,
      "Tài khoản đã thay đổi. Vui lòng đăng nhập lại.",
    );
  const reading = method === "GET";
  const { res, result } = await withRequestDeadline(
    async (signal) => {
      const res = await fetch(path, {
        method,
        headers: {
          Authorization: "Bearer " + session.access_token,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(version === undefined
            ? {}
            : { "If-Match": versionEtag(version) }),
          ...(cached ? { "If-None-Match": versionEtag(cached.version) } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        cache: "no-store",
        signal,
      });
      const result =
        res.status === 304 ? null : await res.json().catch(() => null);
      return { res, result };
    },
    reading ? READ_DEADLINE_MS : WRITE_DEADLINE_MS,
  ).catch((error) => {
    if (!reading) throw Error(UNCERTAIN_MUTATION);
    if (error instanceof RequestDeadlineError)
      throw Error("Máy chủ phản hồi quá lâu. Vui lòng thử lại.");
    throw Error("Không thể kết nối máy chủ. Vui lòng thử lại.");
  });
  if (res.status === 304 && cached) return cached.value;
  // A gateway/server failure may happen after the database has committed.
  // Do not give an ordinary retry message for a write with an unknown outcome.
  if (!reading && res.status >= 500) throw Error(UNCERTAIN_MUTATION);
  if (!res.ok)
    throw new ApiRequestError(
      res.status,
      typeof result?.error === "string" && result.error.length <= 300
        ? result.error
        : "Máy chủ không thể xử lý yêu cầu.",
    );
  if (
    !result ||
    typeof result !== "object" ||
    Array.isArray(result) ||
    !Object.hasOwn(result, "data")
  )
    throw Error(
      reading ? "Phản hồi máy chủ không hợp lệ." : UNCERTAIN_MUTATION,
    );
  return result.data as T;
}
export async function api<Op extends TravelOperation>(
  op: Op,
  payload: unknown,
  expectedUser: string,
): Promise<TravelResults[Op]> {
  const p = payload as Record<string, unknown>;
  const trip = "/api/trips/" + encodeURIComponent(String(p.id));
  const invite = "/api/invites/" + encodeURIComponent(String(p.token));
  switch (op) {
    case "list":
      return requestApi(expectedUser, "/api/trips");
    case "preview":
      return requestApi(expectedUser, invite);
    case "join":
      return requestApi(expectedUser, invite + "/accept", "POST", p.member ? { member: p.member } : {});
    case "invite":
      return requestApi(expectedUser, trip + "/invites", "POST", {});
    case "revoke":
      return requestApi(expectedUser, trip + "/invites/current", "DELETE");
    case "remove":
      return requestApi(
        expectedUser,
        trip + "/members/" + encodeURIComponent(String(p.member)),
        "DELETE",
      );
    // Legacy endpoint remains available for older clients.
    default:
      return requestApi(expectedUser, "/api/travel", "POST", { op, payload });
  }
}

export async function getTripSnapshot(
  id: string,
  old: Trip | undefined,
  expectedUser: string,
): Promise<Trip | null> {
  try {
    return await requestApi<Trip>(
      expectedUser,
      "/api/trips/" + encodeURIComponent(id),
      "GET",
      undefined,
      undefined,
      old && old.id === id ? { version: old.version, value: old } : undefined,
    );
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) return null;
    throw error;
  }
}
export function addGuestMembers(
  trip: Trip,
  guestNames: string[],
  expectedUser: string,
) {
  return requestApi<Trip>(
    expectedUser,
    "/api/trips/" + encodeURIComponent(trip.id) + "/members",
    "POST",
    { guestNames },
    trip.version,
  );
}
export function leaveTrip(trip: Trip, expectedUser: string) {
  return requestApi<null>(
    expectedUser,
    "/api/trips/" + encodeURIComponent(trip.id) + "/members/me",
    "DELETE",
  );
}
export function deleteTrip(trip: Trip, expectedUser: string) {
  return requestApi<null>(
    expectedUser,
    "/api/trips/" + encodeURIComponent(trip.id),
    "DELETE",
    undefined,
    trip.version,
  );
}
export function readDemo(): Trip[] {
  try {
    const raw = localStorage.getItem(storage);
    const parsed = parseSavedTrips(raw);
    if (parsed) return parsed;
    // Keep a recovery copy if an older browser/device has malformed data.
    if (raw !== null && localStorage.getItem(storage + "-recovery") === null) {
      try {
        localStorage.setItem(storage + "-recovery", raw);
      } catch {
        /* Storage may be full. */
      }
    }
  } catch {
    /* Demo can still display sample data when storage is unavailable. */
  }
  return samples();
}

export async function persistTrip(
  trips: Trip[],
  data: Trip,
  create: boolean,
  expectedUser: string,
) {
  if (configuration.mode === "invalid") throw Error(configuration.message);
  if (!validMoneyExposure(data))
    throw Error("Tổng tiền chuyến đi vượt giới hạn số nguyên an toàn.");
  if (data.end < data.start || data.end > day(365, new Date(data.start)))
    throw Error("Chọn khoảng thời gian từ 1 đến 366 ngày.");
  if (data.events.some((e) => e.date < data.start || e.date > data.end))
    throw Error("Có hoạt động ngoài thời gian chuyến đi.");
  let updated: Trip;
  if (db) {
    const mutation = tripMutation(
      trips.find((t) => t.id === data.id),
      data,
      create,
    );
    if (!mutation) return trips;
    updated = await requestApi<Trip>(
      expectedUser,
      mutation.path,
      mutation.method,
      mutation.body,
      mutation.version,
    );
    if (
      !updated ||
      updated.id !== data.id ||
      updated.version !== (create ? 0 : data.version + 1) ||
      !Array.isArray(updated.members) ||
      !Array.isArray(updated.events) ||
      !Array.isArray(updated.expenses) ||
      !Array.isArray(updated.payments)
    )
      throw Error(UNCERTAIN_MUTATION);
  } else updated = { ...data, version: data.version + Number(!create) };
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
  if (!db) {
    try {
      localStorage.setItem(storage, JSON.stringify(result));
    } catch {
      throw Error(
        "Không thể lưu trên thiết bị. Kiểm tra dung lượng hoặc quyền lưu trữ trình duyệt.",
      );
    }
  }

  return result;
}
