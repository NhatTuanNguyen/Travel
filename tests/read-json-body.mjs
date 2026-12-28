import assert from "node:assert/strict";
import test from "node:test";
import { readJsonBody } from "../app/lib/api/read-json-body.ts";

const encode = (value) => new TextEncoder().encode(value);
function request(chunks, headers = {}, onCancel = () => {}) {
  let index = 0;
  return new Request("https://example.test", {
    method: "POST", headers, duplex: "half",
    body: new ReadableStream({
      pull(controller) {
        if (index === chunks.length) controller.close();
        else controller.enqueue(chunks[index++]);
      },
      cancel: onCancel,
    }, { highWaterMark: 0 }),
  });
}
test("JSON body limit is enforced in bytes even without Content-Length", async () => {
  const raw = encode('{"name":"Đà Nẵng"}');
  const req = request([raw.slice(0, 3), raw.slice(3)], { "content-length": "2" });
  assert.deepEqual(await readJsonBody(req, raw.length - 1), {
    ok: false, status: 413, message: "Dữ liệu quá lớn.",
  });
});
test("valid fragmented UTF-8 and exact byte boundary work", async () => {
  const raw = encode('{"name":"Đà Nẵng"}');
  const result = await readJsonBody(request(Array.from(raw, (b) => Uint8Array.of(b))), raw.length);
  assert.deepEqual(result, { ok: true, value: { name: "Đà Nẵng" } });
});
test("oversized chunked input cancels further consumption", async () => {
  let cancelled = false;
  const req = request([encode("1234"), encode("5678"), encode("9012")], {}, () => { cancelled = true; });
  assert.equal((await readJsonBody(req, 5)).status, 413);
  assert.equal(cancelled, true);
});
test("invalid JSON, invalid UTF-8 and empty routes preserve 400 semantics", async () => {
  for (const chunks of [[encode("{")], [Uint8Array.of(0xff)], []])
    assert.equal((await readJsonBody(request(chunks), 200)).status, 400);
  assert.deepEqual(await readJsonBody(request([]), 200, true), { ok: true, value: {} });
  const noBody = new Request("https://example.test", { method: "POST" });
  assert.equal((await readJsonBody(noBody, 200)).status, 400);
  assert.deepEqual(await readJsonBody(noBody, 200, true), { ok: true, value: {} });
});
test("declared oversized requests are rejected early; failed streams report 400", async () => {
  assert.equal((await readJsonBody(request([], { "content-length": "201" }), 200)).status, 413);
  const failed = new Request("https://example.test", {
    method: "POST", duplex: "half",
    body: new ReadableStream({ pull(c) { c.error(new Error("internal socket")); } }),
  });
  assert.deepEqual(await readJsonBody(failed, 200), {
    ok: false, status: 400, message: "Dữ liệu JSON không hợp lệ.",
  });
});
