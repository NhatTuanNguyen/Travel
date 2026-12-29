import { withAdminApi, adminJson } from "../../../lib/admin/server";
import { readJsonBody } from "../../../lib/api/read-json-body";
import { listPayload, statusUpdate } from "../../../lib/feedback/model";
import { callFeedback, FeedbackApiError } from "../../../lib/feedback/server";

export async function GET(request: Request) {
  return withAdminApi(
    request,
    async ({ db }) => {
      const payload = listPayload(new URL(request.url).searchParams, true);
      if (!payload)
        return adminJson({ error: "Bộ lọc hoặc trang không hợp lệ." }, 400);
      try {
        return adminJson({
          data: await callFeedback(db, "admin_list", payload),
        });
      } catch (error) {
        if (error instanceof FeedbackApiError)
          return adminJson({ error: error.message }, error.status);
        throw error;
      }
    },
    true,
  );
}

export async function PATCH(request: Request) {
  return withAdminApi(
    request,
    async ({ db }) => {
      const result = await readJsonBody(request, 4_000);
      if (result.ok === false)
        return adminJson({ error: result.message }, result.status);
      const payload = statusUpdate(result.value);
      if (!payload)
        return adminJson({ error: "Trạng thái góp ý không hợp lệ." }, 400);
      try {
        return adminJson({
          data: await callFeedback(db, "admin_set_status", payload),
        });
      } catch (error) {
        if (error instanceof FeedbackApiError)
          return adminJson({ error: error.message }, error.status);
        throw error;
      }
    },
    true,
  );
}
