import { readJsonBody } from "../../lib/api/read-json-body";
import { profileName } from "../../lib/supabase/auth-flow";
import { readSupabaseConfig } from "../../lib/supabase/config";
import { createBearerClient } from "../../lib/supabase/server";
import {
  readBearerToken,
  rpcPublicError,
} from "../../lib/supabase/travel-request";

const json = (body: object, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

async function handler(request: Request) {
  const config = readSupabaseConfig();
  if (config.mode !== "live")
    return json({ error: "Supabase chưa được cấu hình." }, 503);
  const token = readBearerToken(request.headers.get("Authorization"));
  if (!token) return json({ error: "Cần đăng nhập." }, 401);
  try {
    const db = createBearerClient(config, token);
    const { data, error } = await db.auth.getUser(token);
    if (
      error &&
      (error.status === undefined || error.status === 0 || error.status >= 500)
    )
      return json({ error: "Không thể kết nối dịch vụ đăng nhập." }, 503);
    if (error?.status === 429)
      return json({ error: "Quá nhiều yêu cầu. Vui lòng thử lại sau." }, 429);
    if (error || !data.user)
      return json({ error: "Phiên đăng nhập không hợp lệ." }, 401);

    const reading = request.method === "GET";
    let payload = {};
    if (!reading) {
      const body = await readJsonBody(request, 4000);
      if (body.ok === false) return json({ error: body.message }, body.status);
      const value = body.value as Record<string, unknown> | null;
      if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value) ||
        typeof value.requestId !== "string" ||
        typeof value.start !== "string" ||
        typeof value.version !== "number" ||
        !Number.isSafeInteger(value.version) ||
        value.version < 0
      )
        return json({ error: "Dữ liệu sao chép không hợp lệ." }, 400);
      payload = {
        requestId: value.requestId,
        start: value.start,
        version: value.version,
        ownerName:
          Array.from(
            profileName(data.user.user_metadata, data.user.email),
            (c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c),
          )
            .join("")
            .trim()
            .slice(0, 60) || "Bạn",
      };
    }
    const result = await db.rpc("demo_trip", {
      p_op: reading ? "get" : "clone",
      p_payload: payload,
    });
    if (result.error) {
      const mapped = rpcPublicError(result.status, result.error);
      return json({ error: mapped.message }, mapped.status);
    }
    return json({ data: result.data }, reading ? 200 : 201);
  } catch {
    return json({ error: "Không thể kết nối máy chủ." }, 503);
  }
}
export const GET = handler;
export const POST = handler;
