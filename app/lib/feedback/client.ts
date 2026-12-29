import { db } from "../supabase/browser";
import { sessionTokenForAccount } from "../supabase/session-account";
import { withRequestDeadline, WRITE_DEADLINE_MS, READ_DEADLINE_MS } from "../api/deadline";

export class FeedbackRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function feedbackFetch<T>(accountId: string, query = "", init?: RequestInit): Promise<T> {
  const write = init?.method === "POST";
  return withRequestDeadline(async (signal) => {
    if (!db) throw new FeedbackRequestError(503, "Góp ý chỉ khả dụng khi kết nối Supabase.");
    const { data, error } = await db.auth.getSession();
    const token = sessionTokenForAccount(data.session, accountId);
    if (error || !token) throw new FeedbackRequestError(401, "Vui lòng đăng nhập lại.");
    const response = await fetch("/api/feedback" + query, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      cache: "no-store",
      redirect: "error",
      signal,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok)
      throw new FeedbackRequestError(response.status,
        write && response.status >= 500
          ? "Chưa xác nhận được kết quả. Hãy giữ nguyên nội dung rồi thử lại; ViVu sẽ không gửi trùng."
          : typeof result?.error === "string" && result.error.length <= 300 ? result.error : "Không thể tải góp ý.");
    if (!result || typeof result !== "object" || !("data" in result)) throw new Error("Phản hồi không hợp lệ.");
    return result.data as T;
  }, write ? WRITE_DEADLINE_MS : READ_DEADLINE_MS);
}
