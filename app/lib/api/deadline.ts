// Bound interactive network work, including reading a response body. A
// timed-out write may already have committed; the caller must never retry it
// silently. The signal cancels browser fetch where supported.
export const READ_DEADLINE_MS = 20_000;
export const WRITE_DEADLINE_MS = 30_000;

export class RequestDeadlineError extends Error {
  constructor() {
    super("Request deadline exceeded.");
    this.name = "RequestDeadlineError";
  }
}

export async function withRequestDeadline<T>(
  work: (signal: AbortSignal) => Promise<T>,
  timeoutMs = READ_DEADLINE_MS,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new RequestDeadlineError());
      controller.abort();
    }, timeoutMs);
  });
  try {
    // Promise.race also releases the UI if a library does not honor abort.
    return await Promise.race([
      Promise.resolve().then(() => work(controller.signal)),
      deadline,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
