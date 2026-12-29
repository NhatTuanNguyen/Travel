import {
  AdminApiError,
  adminJson,
  adminRpcError,
  withAdminApi,
} from "../../../lib/admin/server";
import { readJsonBody } from "../../../lib/api/read-json-body";
import type { Json } from "../../../lib/supabase/database.types";

const reads = ["overview", "users", "trips", "settings"] as const;
const writes = ["review_user", "review_trip", "settings_update"] as const;
function validOp(op: unknown, list: readonly string[]): op is string {
  return typeof op === "string" && list.includes(op);
}

async function route(request: Request) {
  return withAdminApi(
    request,
    async ({ db }) => {
      let op: string;
      let payload: Json;
      if (request.method === "GET") {
        const query = new URL(request.url).searchParams;
        const action = query.get("op");
        if (!validOp(action, reads))
          throw new AdminApiError(400, "Thao tác không hợp lệ.");
        op = action;
        payload = ["users", "trips"].includes(op)
          ? {
              q: query.get("q") ?? "",
              state: query.get("state") ?? "all",
              offset: Number(query.get("offset") ?? "0"),
              limit: Number(query.get("limit") ?? "20"),
            }
          : {};
      } else {
        const parsed = await readJsonBody(request, 8192);
        if (parsed.ok === false)
          throw new AdminApiError(parsed.status, parsed.message);
        const value = parsed.value;
        if (!value || typeof value !== "object" || Array.isArray(value))
          throw new AdminApiError(400, "Dữ liệu không hợp lệ.");
        const body = value as Record<string, unknown>;
        if (
          !validOp(body.op, writes) ||
          !body.payload ||
          typeof body.payload !== "object" ||
          Array.isArray(body.payload)
        )
          throw new AdminApiError(400, "Thao tác hoặc dữ liệu không hợp lệ.");
        op = body.op;
        payload = body.payload as Json;
      }
      const result = await db
        .rpc("vivu_admin", { op, payload })
        .abortSignal(AbortSignal.timeout(15000));
      if (result.error) throw adminRpcError(result.error, result.status);
      return adminJson({ data: result.data });
    },
    true,
  );
}

export const GET = route;
export const PATCH = route;
