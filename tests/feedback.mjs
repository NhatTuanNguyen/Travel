import test from "node:test";
import assert from "node:assert/strict";
import { draftError, submission, statusUpdate, listPayload, isFeedbackItem, isUserFeedbackList } from "../app/lib/feedback/model.ts";

const requestId = "00000000-0000-4000-8000-000000000001";
const draft = { category: "bug", title: "  Lỗi bản đồ  ", message: "  Địa điểm không tải được.  ", requestId };

test("feedback submission only forwards allowed fields and trims edge whitespace", () => {
  assert.deepEqual(submission({ ...draft, userId: "other", status: "completed" }), {
    requestId, category: "bug", title: "Lỗi bản đồ", message: "Địa điểm không tải được.",
  });
  for (const invalid of [
    { category: "constructor" }, { title: "hi" }, { title: "title\nline" },
    { message: "x".repeat(2001) }, { message: "\u0000sample message" },
  ]) {
    assert.ok(draftError({ ...draft, ...invalid }));
    assert.equal(submission({ ...draft, ...invalid }), null);
  }
  assert.equal(submission({ ...draft, requestId: "bad" }), null);
});

test("feedback filters and pagination are bounded and normal users cannot set other predicates", () => {
  assert.deepEqual(listPayload(new URLSearchParams("status=completed&userId=other"), false), { limit: 20, offset: 0 });
  assert.deepEqual(listPayload(new URLSearchParams("category=bug&status=new&q=%20Bản%20đồ%20&limit=10&offset=20"), true), {
    limit: 10, offset: 20, category: "bug", status: "new", q: "Bản đồ",
  });
  for (const input of ["limit=51", "offset=50001", "offset=-1", "limit=1.2", "status=admin", "category=__proto__", "q="+ "a".repeat(121)])
    assert.equal(listPayload(new URLSearchParams(input), true), null);
  assert.equal(statusUpdate({ id: requestId, status: "completed", expectedStatus: "new" }).status, "completed");
  assert.equal(statusUpdate({ id: requestId, status: "completed" }), null);
});

test("feedback response parsing rejects invalid status, date, identity and list", () => {
  const item = { id: requestId, category: "bug", title: "Lỗi", message: "Thông tin", status: "new",
    createdAt: "2026-12-29T10:00:00Z", updatedAt: "2026-12-29T10:00:00Z" };
  assert.equal(isFeedbackItem(item), true);
  assert.equal(isFeedbackItem({ ...item, reporterId: "forged" }), false);
  assert.equal(isFeedbackItem({ ...item, updatedAt: "bad" }), false);
  assert.equal(isUserFeedbackList({items:[item],total:1,enabled:true}), true);
  assert.equal(isUserFeedbackList({items:[item],total:-1,enabled:true}), false);
  assert.equal(isUserFeedbackList({items:[item],total:1}), false);
});
