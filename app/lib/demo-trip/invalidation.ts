// Public sample cache is still tied to the verified account. Same-browser
// administrator writes invalidate it immediately, regardless of active view.
export const DEMO_CHANGED = "vivu:demo-changed";
export const FEEDBACK_CHANGED = "vivu:feedback-changed";
export function invalidateDemo() {
  window.dispatchEvent(new Event(DEMO_CHANGED));
}
export function invalidateFeedback() {
  window.dispatchEvent(new Event(FEEDBACK_CHANGED));
}
