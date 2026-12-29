import assert from "node:assert/strict";
import test from "node:test";
import { requestCameraStream } from "../app/lib/pose/camera-request.ts";

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function fakeStream() {
  const tracks = [0, 1].map(() => ({
    stops: 0,
    onended() {},
    stop() { this.stops++; },
  }));
  return { tracks, getTracks: () => tracks };
}

test("a cancelled high-resolution request never opens the fallback camera", async () => {
  const first = deferred();
  const calls = [];
  let current = true;
  const request = requestCameraStream("environment", {
    getUserMedia: (constraints) => {
      calls.push(constraints);
      return first.promise;
    },
  }, () => current);
  current = false;
  first.reject(new DOMException("Unsupported resolution", "OverconstrainedError"));
  await assert.rejects(request, { name: "AbortError" });
  assert.equal(calls.length, 1);
});

test("active camera requests retry unsupported resolution using loose constraints", async () => {
  const calls = [];
  const stream = fakeStream();
  const result = await requestCameraStream("user", {
    getUserMedia: async (constraints) => {
      calls.push(constraints);
      if (calls.length === 1) throw new DOMException("Unsupported resolution", "OverconstrainedError");
      return stream;
    },
  });
  assert.equal(result, stream);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], { audio: false, video: { facingMode: { ideal: "user" } } });
  assert.ok(stream.tracks.every((track) => track.stops === 0));
});

for (const fallback of [false, true]) {
  test(`camera hardware is stopped after a cancelled ${fallback ? "fallback" : "initial"} request succeeds`, async () => {
    const pending = deferred();
    const stream = fakeStream();
    let current = true;
    let calls = 0;
    const request = requestCameraStream("user", {
      getUserMedia: async () => {
        ++calls;
        if (fallback && calls === 1) throw new DOMException("Unsupported resolution", "OverconstrainedError");
        return pending.promise;
      },
    }, () => current);
    await Promise.resolve();
    assert.equal(calls, fallback ? 2 : 1);
    current = false;
    pending.resolve(stream);
    await assert.rejects(request, { name: "AbortError" });
    assert.ok(stream.tracks.every((track) => track.stops === 1 && track.onended === null));
  });
}

test("camera permission denial is not retried", async () => {
  let calls = 0;
  await assert.rejects(requestCameraStream("user", {
    getUserMedia: async () => {
      ++calls;
      throw new DOMException("Permission denied", "NotAllowedError");
    },
  }), { name: "NotAllowedError" });
  assert.equal(calls, 1);
});
