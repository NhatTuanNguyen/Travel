import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RequestDeadlineError,
  withRequestDeadline,
} from "../app/lib/api/deadline.ts";

test("returns successful work and preserves original errors before the deadline", async () => {
  let signal;
  assert.equal(
    await withRequestDeadline(async (s) => {
      signal = s;
      return 42;
    }, 50),
    42,
  );
  assert.equal(signal.aborted, false);
  const error = Error("network failure");
  await assert.rejects(
    withRequestDeadline(async () => {
      throw error;
    }, 50),
    (e) => e === error,
  );
});
test("deadline aborts fetch/body processing and never retries the operation", async () => {
  let calls = 0;
  let signal;
  await assert.rejects(
    withRequestDeadline((s) => {
      calls++;
      signal = s;
      return new Promise((_, reject) =>
        s.addEventListener("abort", () => reject(s.reason), { once: true }),
      );
    }, 25),
    RequestDeadlineError,
  );
  assert.equal(calls, 1);
  assert.equal(signal.aborted, true);
});
test("UI recovers from a library that does not honor abort; late resolution remains ignored", async () => {
  let resolve;
  const pending = new Promise((r) => {
    resolve = r;
  });
  await assert.rejects(
    withRequestDeadline(() => pending, 25),
    RequestDeadlineError,
  );
  resolve("late");
  assert.equal(await pending, "late");
});
