import {
  adminJson,
  adminRpcError,
  withAdminApi,
} from "../../../lib/admin/server";
import { readJsonBody } from "../../../lib/api/read-json-body";
import type { Json } from "../../../lib/supabase/database.types";

export async function GET(request: Request) {
  return withAdminApi(
    request,
    async ({ db }) => {
      const result = await db.rpc("demo_trip", {
        p_op: "admin_get",
        p_payload: {},
      });
      if (result.error) throw adminRpcError(result.error, result.status);
      return adminJson({ data: result.data });
    },
    true,
  );
}
export async function PATCH(request: Request) {
  return withAdminApi(
    request,
    async ({ db }) => {
      const parsed = await readJsonBody(request, 80_000);
      if (parsed.ok === false)
        return adminJson({ error: parsed.message }, parsed.status);
      const result = await db.rpc("demo_trip", {
        p_op: "admin_update",
        p_payload: parsed.value as Json,
      });
      if (result.error) {
        // Give a useful, bounded validation message without exposing SQL internals.
        if (result.error.code === "22023")
          return adminJson(
            {
              error:
                "Kiểm tra lại tên, ngày, người chia, tổng tiền chia và công nợ đã thanh toán.",
            },
            400,
          );
        throw adminRpcError(result.error, result.status);
      }
      return adminJson({ data: result.data });
    },
    true,
  );
}
