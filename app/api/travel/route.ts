import { readSupabaseConfig } from "../../lib/supabase/config";
import { createBearerClient } from "../../lib/supabase/server";
import { parseTravelRequest, readBearerToken, rpcErrorStatus } from "../../lib/supabase/travel-request";

function response(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const config = readSupabaseConfig();
  if (config.mode !== "live")
    return response({ error: "Supabase chưa được cấu hình đúng." }, 503);
  const token = readBearerToken(request.headers.get("Authorization"));
  if (!token) return response({ error: "Cần đăng nhập." }, 401);

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return response({ error: "Dữ liệu JSON không hợp lệ." }, 400);
  }
  const body = parseTravelRequest(parsed);
  if (!body) return response({ error: "Thao tác hoặc dữ liệu không hợp lệ." }, 400);

  try {
    const db = createBearerClient(config, token);
    const { data, error, status } = await db.rpc("travel", body);
    if (error) {
      const code = rpcErrorStatus(status);
      return response({
        error: code === 503 ? "Không thể kết nối Supabase. Vui lòng thử lại." :
          code === 401 ? "Phiên đăng nhập đã hết hạn hoặc không hợp lệ." :
          code === 403 ? "Bạn không có quyền truy cập." : error.message,
      }, code);
    }
    return response({ data });
  } catch {
    return response({ error: "Không thể kết nối Supabase. Vui lòng thử lại." }, 503);
  }
}
