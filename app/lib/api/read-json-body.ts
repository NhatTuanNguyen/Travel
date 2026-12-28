type JsonBodyResult =
  | { ok: true; value: unknown }
  | { ok: false; status: 400 | 413; message: string };

const invalidJson = (): JsonBodyResult => ({
  ok: false, status: 400, message: "Dữ liệu JSON không hợp lệ.",
});
const tooLarge = (): JsonBodyResult => ({
  ok: false, status: 413, message: "Dữ liệu quá lớn.",
});

// Enforce bytes actually consumed, regardless of Content-Length. Stop reading
// immediately at the limit instead of allocating the entire request first.
export async function readJsonBody(
  request: Request,
  maxBytes: number,
  allowEmpty = false,
): Promise<JsonBodyResult> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes)
    return tooLarge();
  if (!request.body) return allowEmpty ? { ok: true, value: {} } : invalidJson();

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const parts: string[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        return tooLarge();
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    const raw = parts.join("");
    return { ok: true, value: !raw && allowEmpty ? {} : JSON.parse(raw) };
  } catch {
    void reader.cancel().catch(() => {});
    return invalidJson();
  } finally {
    reader.releaseLock();
  }
}
