import { readJsonBody } from "../../lib/api/read-json-body";
import { ApiError, handleRest } from "../../lib/api/rest";
import { matchesTripEtag, versionEtag } from "../../lib/api/snapshot";
import { readSupabaseConfig } from "../../lib/supabase/config";
import { createBearerClient } from "../../lib/supabase/server";
import {
  readBearerToken,
  rpcPublicError,
} from "../../lib/supabase/travel-request";
import { profileName } from "../../lib/supabase/auth-flow";
import { balances, validMoneyExposure } from "../../model";
import type { Json } from "../../lib/supabase/database.types";

const json = (body: object, status = 200, version?: number) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(version === undefined ? {} : { ETag: versionEtag(version) }),
    },
  });
type Ctx = { params: Promise<{ resource: string[] }> };
async function route(request: Request, { params }: Ctx) {
  const config = readSupabaseConfig();
  if (config.mode !== "live")
    return json({ error: "Supabase chưa được cấu hình." }, 503);
  const token = readBearerToken(request.headers.get("Authorization"));
  if (!token) return json({ error: "Cần đăng nhập." }, 401);
  try {
    const db = createBearerClient(config, token);
    const { data, error } = await db.auth.getUser(token);
    if (error && (error.status === undefined || error.status === 0 || error.status >= 500))
      return json({ error: "Không thể kết nối Supabase Auth." }, 503);
    if (error?.status === 429)
      return json({ error: "Quá nhiều yêu cầu. Vui lòng thử lại sau." }, 429);
    if (error || !data.user)
      return json({ error: "Phiên đăng nhập không hợp lệ." }, 401);
    let body: unknown;
    if (["POST", "PATCH"].includes(request.method)) {
      const parsed = await readJsonBody(request, 100_000, true);
      if (parsed.ok === false) return json({ error: parsed.message }, parsed.status);
      body = parsed.value;
    }
    const path = (await params).resource;
    const result = await handleRest(
      {
        user: {
          id: data.user.id,
          name: profileName(data.user.user_metadata, data.user.email),
        },
        balances,
        validateMoney: validMoneyExposure,
        rpc: async (op, payload) => {
          const r = op.startsWith("member_")
            ? await db.rpc("trip_membership", { op: op.slice(7), payload: payload as Json })
            : await db.rpc("travel", { op, payload: payload as Json });
          if (r.error) {
            const mapped = rpcPublicError(r.status, r.error);
            throw new ApiError(mapped.status, mapped.message);
          }
          return r.data;
        },
      },
      {
        method: request.method,
        path,
        query: new URL(request.url).searchParams,
        ifMatch: request.headers.get("If-Match"),
        body,
      },
    );
    // The user and current membership have already been verified. Never send
    // a 304 for a trip that is no longer accessible, even if an old ETag matches.
    if (
      request.method === "GET" &&
      path.length === 2 &&
      path[0] === "trips" &&
      matchesTripEtag(request.headers.get("If-None-Match"), result.version)
    )
      return new Response(null, {
        status: 304,
        headers: {
          "Cache-Control": "private, no-store",
          ETag: versionEtag(result.version!),
        },
      });
    return json({ data: result.data }, result.status ?? 200, result.version);
  } catch (error) {
    return error instanceof ApiError
      ? json({ error: error.message }, error.status)
      : json({ error: "Không thể xử lý yêu cầu." }, 503);
  }
}
export const GET = route;
export const POST = route;
export const PATCH = route;
export const DELETE = route;
