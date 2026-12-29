export const feedbackCategories = {
  bug: "Báo lỗi",
  feature: "Đề xuất tính năng",
  experience: "Trải nghiệm sử dụng",
} as const;
export const feedbackStatuses = {
  new: "Mới",
  reviewing: "Đang xem xét",
  in_progress: "Đang xử lý",
  completed: "Đã hoàn thành",
} as const;
export type FeedbackCategory = keyof typeof feedbackCategories;
export type FeedbackStatus = keyof typeof feedbackStatuses;
export type FeedbackDraft = {
  category: FeedbackCategory;
  title: string;
  message: string;
};
export type FeedbackSubmission = FeedbackDraft & { requestId: string };
export type FeedbackItem = FeedbackDraft & {
  id: string;
  status: FeedbackStatus;
  createdAt: string;
  updatedAt: string;
  reporterId?: string;
};
export type FeedbackList = { items: FeedbackItem[]; total: number };
export type UserFeedbackList = FeedbackList & { enabled: boolean };

export const PAGE_SIZE = 20;
export const MAX_OFFSET = 50_000;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const controlCharacters = /[\u0000-\u001f\u007f-\u009f]/;

export function isFeedbackCategory(value: unknown): value is FeedbackCategory {
  return typeof value === "string" && Object.hasOwn(feedbackCategories, value);
}
export function isFeedbackStatus(value: unknown): value is FeedbackStatus {
  return typeof value === "string" && Object.hasOwn(feedbackStatuses, value);
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function draftError(input: unknown): string | null {
  if (!record(input) || !isFeedbackCategory(input.category))
    return "Hãy chọn loại góp ý.";
  if (typeof input.title !== "string" || input.title.trim().length < 4 ||
      input.title.trim().length > 120 || controlCharacters.test(input.title.trim()))
    return "Tiêu đề cần từ 4 đến 120 ký tự, trên một dòng.";
  if (typeof input.message !== "string" || input.message.trim().length < 10 ||
      input.message.trim().length > 2000 ||
      controlCharacters.test(input.message.trim().replace(/[\n\r\t]/g, "")))
    return "Nội dung góp ý cần từ 10 đến 2.000 ký tự.";
  return null;
}
export function submission(input: unknown): FeedbackSubmission | null {
  if (!record(input) || typeof input.requestId !== "string" || !UUID.test(input.requestId) ||
      draftError(input) !== null)
    return null;
  return {
    requestId: input.requestId,
    category: input.category as FeedbackCategory,
    title: (input.title as string).trim(),
    message: (input.message as string).trim(),
  };
}
export function statusUpdate(input: unknown): { id: string; status: FeedbackStatus; expectedStatus: FeedbackStatus } | null {
  if (!record(input) || typeof input.id !== "string" || !UUID.test(input.id) ||
      !isFeedbackStatus(input.status) || !isFeedbackStatus(input.expectedStatus))
    return null;
  return { id: input.id, status: input.status, expectedStatus: input.expectedStatus };
}

export function listPayload(query: URLSearchParams, administrator: boolean) {
  const number = (key: string, fallback: number, min: number, max: number) => {
    const value = query.get(key);
    if (value === null) return fallback;
    if (!/^\d{1,5}$/.test(value)) return null;
    const parsed = Number(value);
    return parsed >= min && parsed <= max ? parsed : null;
  };
  const limit = number("limit", PAGE_SIZE, 1, 50),
    offset = number("offset", 0, 0, MAX_OFFSET);
  if (limit === null || offset === null) return null;
  if (!administrator) return { limit, offset };
  const category = query.get("category"), status = query.get("status"),
    q = query.get("q")?.trim() ?? "";
  if ((category && !isFeedbackCategory(category)) || (status && !isFeedbackStatus(status)) ||
      q.length > 120 || controlCharacters.test(q))
    return null;
  return { limit, offset, ...(category ? { category } : {}), ...(status ? { status } : {}), q };
}

export function isFeedbackItem(input: unknown): input is FeedbackItem {
  return record(input) && typeof input.id === "string" && UUID.test(input.id) &&
    isFeedbackCategory(input.category) && isFeedbackStatus(input.status) &&
    typeof input.title === "string" && typeof input.message === "string" &&
    typeof input.createdAt === "string" && Number.isFinite(Date.parse(input.createdAt)) &&
    typeof input.updatedAt === "string" && Number.isFinite(Date.parse(input.updatedAt)) &&
    (input.reporterId === undefined || (typeof input.reporterId === "string" && UUID.test(input.reporterId)));
}
export function isFeedbackList(input: unknown): input is FeedbackList {
  return record(input) && Array.isArray(input.items) && input.items.every(isFeedbackItem) &&
    typeof input.total === "number" && Number.isSafeInteger(input.total) && input.total >= 0;
}
export function isUserFeedbackList(input: unknown): input is UserFeedbackList {
  return isFeedbackList(input) && typeof (input as UserFeedbackList).enabled === "boolean";
}
