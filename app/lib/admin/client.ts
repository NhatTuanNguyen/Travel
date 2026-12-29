import { db } from "../supabase/browser";
import { sessionTokenForAccount } from "../supabase/session-account";
import {
  READ_DEADLINE_MS,
  WRITE_DEADLINE_MS,
  withRequestDeadline,
} from "../api/deadline";

export class AdminRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const ADMIN_ACCESS_LOST = "vivu:admin-access-lost";
const reportAccessLost = (accountId: string) =>
  window.dispatchEvent(new CustomEvent(ADMIN_ACCESS_LOST, { detail: accountId }));

const uncertain =
  "Chưa xác nhận được kết quả lưu. Hãy tải lại dữ liệu trước khi thử lại.";

// Only use the session access token for the same-origin admin API. Server and
// SQL are the authority; never infer a privileged role from client metadata.
export async function adminFetch<T>(
  accountId: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const url = new URL(path, window.location.origin);
  if (
    url.origin !== window.location.origin ||
    !url.pathname.startsWith("/api/admin/")
  )
    throw new Error("Đường dẫn quản trị không hợp lệ.");
  if (!db) throw new AdminRequestError(503, "Supabase chưa được cấu hình.");
  const {
    data: { session },
    error,
  } = await withRequestDeadline(() => db.auth.getSession()).catch(() => {
    throw new AdminRequestError(
      503,
      "Dịch vụ đăng nhập phản hồi quá lâu. Vui lòng thử lại.",
    );
  });
  const token = sessionTokenForAccount(session, accountId);
  if (error || !token) {
    reportAccessLost(accountId);
    throw new AdminRequestError(401, "Cần đăng nhập lại.");
  }
  const reading = (init.method ?? "GET").toUpperCase() === "GET";
  const headers = new Headers(init.headers);
  headers.set("Authorization", "Bearer " + token);
  if (init.body !== undefined && init.body !== null)
    headers.set("Content-Type", "application/json");
  const { res, result } = await withRequestDeadline(
    async (signal) => {
      const res = await fetch(url.pathname + url.search, {
        ...init,
        headers,
        cache: "no-store",
        redirect: "error",
        signal,
      });
      const result = await res.json().catch(() => null);
      return { res, result };
    },
    reading ? READ_DEADLINE_MS : WRITE_DEADLINE_MS,
  ).catch(() => {
    throw new AdminRequestError(
      503,
      reading ? "Không thể tải dữ liệu. Vui lòng thử lại." : uncertain,
    );
  });
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) reportAccessLost(accountId);
    throw new AdminRequestError(
      res.status,
      !reading && res.status >= 500
        ? uncertain
        : typeof result?.error === "string" && result.error.length <= 300
          ? result.error
          : "Không thể thực hiện thao tác quản trị.",
    );
  }
  if (!result || !Object.hasOwn(result, "data"))
    throw new Error(reading ? "Dữ liệu phản hồi không hợp lệ." : uncertain);
  return result.data as T;
}
