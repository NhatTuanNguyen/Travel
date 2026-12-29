import { readSupabaseConfig } from "../supabase/config";
import { createBearerClient } from "../supabase/server";
import { readBearerToken } from "../supabase/travel-request";
import type { Json } from "../supabase/database.types";
import { SERVER_AUTH_DEADLINE_MS } from "../supabase/auth-fetch";

export function feedbackJson(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export class FeedbackApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function feedbackRpcError(status: number, error: { code?: string }) {
  if (error.code === "PT423") return new FeedbackApiError(409, "Tính năng góp ý đang tạm ngừng.");
  if (error.code === "PT429" || status === 429)
    return new FeedbackApiError(429, "Bạn đã đạt giới hạn gửi góp ý. Vui lòng thử lại sau.");
  if (error.code === "40001" || status === 409)
    return new FeedbackApiError(409, "Dữ liệu đã thay đổi. Hãy tải lại để kiểm tra.");
  if (error.code === "P0002") return new FeedbackApiError(404, "Không tìm thấy góp ý.");
  if (status === 401) return new FeedbackApiError(401, "Phiên đăng nhập không hợp lệ.");
  if (status === 403 || error.code === "42501") return new FeedbackApiError(403, "Bạn không có quyền thực hiện thao tác.");
  if (status === 0 || status >= 500) return new FeedbackApiError(503, "Không thể kết nối. Vui lòng thử lại.");
  return new FeedbackApiError(400, "Dữ liệu góp ý không hợp lệ.");
}
type BearerClient = ReturnType<typeof createBearerClient>;
export async function callFeedback(
  db: BearerClient,
  op: "list" | "submit" | "admin_list" | "admin_set_status",
  payload: Json,
) {
  const result = await db.rpc("feedback", { op, payload }).abortSignal(AbortSignal.timeout(SERVER_AUTH_DEADLINE_MS));
  if (result.error) throw feedbackRpcError(result.status, result.error);
  return result.data;
}

// Never authorize an account from user-supplied identifiers or cookie content.
// The auth server validates the bearer, then PostgREST checks the RPC under
// that user's DB permissions. There is no service-role credential here.
export async function withFeedbackUser(request: Request, run: (db: BearerClient) => Promise<Response>) {
  const config = readSupabaseConfig();
  if (config.mode !== "live")
    return feedbackJson({ error: "Góp ý chỉ khả dụng khi kết nối Supabase." }, 503);
  const token = readBearerToken(request.headers.get("Authorization"));
  if (!token) return feedbackJson({ error: "Cần đăng nhập." }, 401);
  try {
    const db = createBearerClient(config, token);
    const { data, error } = await db.auth.getUser(token);
    if (error && (error.status === undefined || error.status === 0 || error.status >= 500))
      return feedbackJson({ error: "Không thể xác nhận phiên đăng nhập." }, 503);
    if (error?.status === 429) return feedbackJson({ error: "Vui lòng thử lại sau." }, 429);
    if (!data.user || error) return feedbackJson({ error: "Phiên đăng nhập không hợp lệ." }, 401);
    return await run(db);
  } catch (error) {
    if (error instanceof FeedbackApiError)
      return feedbackJson({ error: error.message }, error.status);
    return feedbackJson({ error: "Không thể kết nối. Vui lòng thử lại." }, 503);
  }
}
