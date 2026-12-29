import { readJsonBody } from "../../lib/api/read-json-body";
import { draftError, listPayload, submission } from "../../lib/feedback/model";
import { callFeedback, feedbackJson, withFeedbackUser } from "../../lib/feedback/server";

export async function GET(request: Request) {
  return withFeedbackUser(request, async (db) => {
    const payload = listPayload(new URL(request.url).searchParams, false);
    if (!payload) return feedbackJson({ error: "Trang không hợp lệ." }, 400);
    return feedbackJson({ data: await callFeedback(db, "list", payload) });
  });
}

export async function POST(request: Request) {
  return withFeedbackUser(request, async (db) => {
    const result = await readJsonBody(request, 16_000);
    if (result.ok === false) return feedbackJson({ error: result.message }, result.status);
    const payload = submission(result.value);
    if (!payload)
      return feedbackJson({ error: draftError(result.value) ?? "Yêu cầu gửi góp ý không hợp lệ." }, 400);
    return feedbackJson({ data: await callFeedback(db, "submit", payload) }, 201);
  });
}
