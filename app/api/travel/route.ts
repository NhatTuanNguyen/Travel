import { readSupabaseConfig } from "../../lib/supabase/config";
import { createBearerClient } from "../../lib/supabase/server";
import { parseTravelRequest, readBearerToken, rpcPublicError } from "../../lib/supabase/travel-request";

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
    if (Number(request.headers.get("content-length") ?? 0) > 1_000_000)
      return response({error:"Dữ liệu quá lớn."},413);
    const raw = await request.text();
    if(raw.length>1_000_000)return response({error:"Dữ liệu quá lớn."},413);
    parsed = JSON.parse(raw);
  } catch {
    return response({ error: "Dữ liệu JSON không hợp lệ." }, 400);
  }
  const body = parseTravelRequest(parsed);
  if (!body) return response({ error: "Thao tác hoặc dữ liệu không hợp lệ." }, 400);

  try {
    const db = createBearerClient(config, token);
    const { data, error, status } = await db.rpc("travel", body);
    if (error) {
      const mapped = rpcPublicError(status,error);
      return response({error:mapped.message},mapped.status);
    }
    return response({ data });
  } catch {
    return response({ error: "Không thể kết nối Supabase. Vui lòng thử lại." }, 503);
  }
}
