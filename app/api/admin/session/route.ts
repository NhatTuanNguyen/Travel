import { adminJson, withAdminApi } from "../../../lib/admin/server";

export function GET(request: Request) {
  return withAdminApi(request, async () =>
    adminJson({ data: { isAdmin: true } }),
  );
}
