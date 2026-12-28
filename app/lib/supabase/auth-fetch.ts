// Bound each server Auth HTTP call separately from the browser UI deadline.
export const SERVER_AUTH_DEADLINE_MS = 15_000;

// A native fetch abort also cancels a stalled response body. Do not race the
// entire Auth SDK operation: a late successful login could otherwise update
// its session cookies after the UI has already reported a timeout.
function requestSignal(timeoutMs: number, parent?: AbortSignal | null) {
  if (parent?.aborted) return parent;
  // Modern Chrome/Safari use the native timeout, which remains active after
  // headers arrive and does not need a JS timer or listener to be retained.
  if (
    typeof AbortSignal.timeout === "function" &&
    (!parent || typeof AbortSignal.any === "function")
  ) {
    const timeout = AbortSignal.timeout(timeoutMs);
    return parent ? AbortSignal.any([parent, timeout]) : timeout;
  }

  // Older Safari: retain the timer until the actual deadline, not just until
  // fetch resolves its headers. Otherwise a stalled body could hang forever.
  const controller = new AbortController();
  const abortFromParent = () => controller.abort(parent?.reason);
  const timer = setTimeout(
    () =>
      controller.abort(
        new DOMException("Auth request timed out", "TimeoutError"),
      ),
    timeoutMs,
  );
  controller.signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", abortFromParent);
    },
    { once: true },
  );
  parent?.addEventListener("abort", abortFromParent, { once: true });
  return controller.signal;
}

export function createAuthDeadlineFetch(
  projectUrl: string,
  timeoutMs: number,
  fetcher: typeof fetch = (input, init) => globalThis.fetch(input, init),
): typeof fetch {
  const projectOrigin = new URL(projectUrl).origin;
  return (input, init) => {
    let url: URL;
    try {
      url = new URL(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
      );
    } catch {
      // Supabase auth requests are absolute URLs. Leave everything else to
      // the original fetch implementation without changing its options.
      return fetcher(input, init);
    }
    if (url.origin !== projectOrigin || !url.pathname.startsWith("/auth/v1/"))
      return fetcher(input, init);

    const inherited =
      init?.signal === undefined && input instanceof Request
        ? input.signal
        : init?.signal;
    return fetcher(input, {
      ...init,
      // Auth data is identity-sensitive and can change independently of the
      // access token (e.g. profile names or account revocation). Never read
      // cached user responses in the browser or Next.js server fetch cache.
      cache: "no-store",
      signal: requestSignal(timeoutMs, inherited),
    });
  };
}
