import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { createBearerClient } from "../supabase/server";
import type { Database } from "../supabase/database.types";
import { readSupabaseConfig } from "../supabase/config";
import { readBearerToken } from "../supabase/travel-request";
import {
  createAuthDeadlineFetch,
  SERVER_AUTH_DEADLINE_MS,
} from "../supabase/auth-fetch";

export class AdminApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const adminJson = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

export function adminRpcError(
  error: { code?: string; message?: string },
  status?: number,
) {
  if (error.code === "42501" || status === 403)
    return new AdminApiError(403, "Bạn không có quyền quản trị.");
  if (status === 401)
    return new AdminApiError(401, "Phiên đăng nhập không hợp lệ.");
  if (error.code === "40001" || error.code === "23505" || status === 409)
    return new AdminApiError(
      409,
      "Dữ liệu đã thay đổi. Hãy tải lại trước khi lưu.",
    );
  if (error.code === "P0002" || status === 404)
    return new AdminApiError(404, "Không tìm thấy mục yêu cầu.");
  if (error.code === "PT429" || status === 429)
    return new AdminApiError(429, "Quá nhiều yêu cầu. Vui lòng thử lại sau.");
  if (error.code?.startsWith("22") || error.code === "23514")
    return new AdminApiError(400, "Dữ liệu hoặc thao tác không hợp lệ.");
  // Do not expose raw database errors, query details or internal identifiers.
  return new AdminApiError(
    503,
    "Không thể kết nối dịch vụ quản trị. Vui lòng thử lại.",
  );
}

type AdminContext = {
  db: ReturnType<typeof createBearerClient>;
  user: User;
};

// No role claim, local storage or user_metadata authorization. Bearer tokens
// must be verified at Auth. Explicit admin RPC handlers enforce the current
// database role inside the same SQL call; the session endpoint checks it here.
export async function withAdminApi(
  request: Request,
  handler: (context: AdminContext) => Promise<Response>,
  roleCheckedByRpc = false,
) {
  const config = readSupabaseConfig();
  if (config.mode !== "live")
    return adminJson({ error: "Supabase chưa được cấu hình." }, 503);
  const token = readBearerToken(request.headers.get("Authorization"));
  if (!token) return adminJson({ error: "Cần đăng nhập." }, 401);
  try {
    const db = createBearerClient(config, token);
    const { data, error } = await db.auth.getUser(token);
    if (
      error &&
      (error.status === undefined || error.status === 0 || error.status >= 500)
    )
      return adminJson({ error: "Không thể kết nối Supabase Auth." }, 503);
    if (error?.status === 429)
      return adminJson(
        { error: "Quá nhiều yêu cầu. Vui lòng thử lại sau." },
        429,
      );
    if (error || !data.user)
      return adminJson({ error: "Phiên đăng nhập không hợp lệ." }, 401);
    if (!roleCheckedByRpc) {
      const role = await db
        .rpc("is_vivu_admin", {})
        .abortSignal(AbortSignal.timeout(SERVER_AUTH_DEADLINE_MS));
      if (role.error) throw adminRpcError(role.error, role.status);
      if (role.data !== true)
        return adminJson({ error: "Bạn không có quyền quản trị." }, 403);
    }
    return await handler({ db, user: data.user });
  } catch (error) {
    return error instanceof AdminApiError
      ? adminJson({ error: error.message }, error.status)
      : adminJson({ error: "Không thể xử lý yêu cầu quản trị." }, 503);
  }
}

export type AdminPageState =
  | { kind: "allowed"; userId: string }
  | { kind: "login" }
  | { kind: "denied" }
  | { kind: "unavailable" };

// Admin pages are gated before rendering any children. The proxy refreshes
// cookies; this read-only Server Component never attempts cookie writes.
export async function adminPageState(): Promise<AdminPageState> {
  const config = readSupabaseConfig();
  if (config.mode !== "live") return { kind: "unavailable" };
  try {
    const jar = await cookies();
    const db = createServerClient<Database>(config.url, config.key, {
      global: {
        fetch: createAuthDeadlineFetch(config.url, SERVER_AUTH_DEADLINE_MS),
      },
      cookies: {
        getAll: () => jar.getAll(),
        setAll: () => {},
      },
    });
    const { data, error } = await db.auth.getUser();
    if (
      error &&
      (error.status === undefined ||
        error.status === 0 ||
        error.status === 429 ||
        error.status >= 500)
    )
      return { kind: "unavailable" };
    if (error || !data.user) return { kind: "login" };
    const role = await db
      .rpc("is_vivu_admin", {})
      .abortSignal(AbortSignal.timeout(SERVER_AUTH_DEADLINE_MS));
    if (role.error) return { kind: "unavailable" };
    return role.data === true
      ? { kind: "allowed", userId: data.user.id }
      : { kind: "denied" };
  } catch {
    return { kind: "unavailable" };
  }
}
