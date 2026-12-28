import test from "node:test";
import assert from "node:assert/strict";
import { assertCiReady } from "../scripts/assert-ci-ready.mjs";

const sha = "a".repeat(40), other = "b".repeat(40);
const run = (id, overrides = {}) => ({
  id, event: "push", head_branch: "main", head_sha: sha,
  status: "completed", conclusion: "success", ...overrides,
});
const payload = (...workflow_runs) => ({ workflow_runs });

test("release accepts successful push CI for exactly the current main SHA", () => {
  assert.equal(assertCiReady(payload(run(2), run(1)), sha), 2);
});
test("release rejects other commits, branches and PR runs", () => {
  assert.throws(() => assertCiReady(payload(run(1,{head_sha:other}),run(2,{head_branch:"feature"}),run(3,{event:"pull_request"})),sha), /has not passed/);
});
test("release rejects pending or failed newest CI even with an older successful run", () => {
  for (const overrides of [{status:"in_progress",conclusion:null},{conclusion:"failure"},{conclusion:"cancelled"},{conclusion:"skipped"}]) {
    assert.throws(() => assertCiReady(payload(run(1),run(2,overrides)),sha), /has not passed/);
  }
});
test("release fails closed on empty or malformed CI result", () => {
  assert.throws(() => assertCiReady(payload(),sha),/has not passed/);
  assert.throws(() => assertCiReady({},sha),/Invalid/);
  assert.throws(() => assertCiReady(payload(run(1)),"main"),/Invalid/);
});
