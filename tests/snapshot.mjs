import { test } from "node:test";
import assert from "node:assert/strict";
import {
  needFullList,
  mergeTripSnapshot,
  versionEtag,
  matchesTripEtag,
  FULL_LIST_INTERVAL_MS,
} from "../app/lib/api/snapshot.ts";
const base = {
  root: "trips",
  id: "a",
  user: "lan",
  loadedUser: "lan",
  loaded: true,
  requested: 1,
  completed: 1,
  lastFullAt: 1000,
  now: 2000,
};
test("targeted sync except dashboard, account changes, focus or periodic full refresh", () => {
  assert.equal(needFullList(base), false);
  for (const patch of [
    { id: undefined },
    { loaded: false },
    { user: "minh" },
    { requested: 2 },
    { now: 1000 + FULL_LIST_INTERVAL_MS },
  ]) {
    assert.equal(needFullList({ ...base, ...patch }), true);
  }
});
test("merge snapshot keeps other trips, removes revoked trip, rejects wrong identity and stale version", () => {
  const a = { id: "a", version: 2 },
    b = { id: "b", version: 1 },
    trips = [a, b];
  assert.equal(mergeTripSnapshot(trips, "a", a), trips);
  assert.equal(mergeTripSnapshot(trips, "a", { id: "a", version: 1 }), trips);
  assert.deepEqual(mergeTripSnapshot(trips, "a", { id: "a", version: 3 }), [
    { id: "a", version: 3 },
    b,
  ]);
  assert.deepEqual(mergeTripSnapshot(trips, "a", null), [b]);
  assert.deepEqual(mergeTripSnapshot([b], "a", a), [b, a]);
  assert.throws(() => mergeTripSnapshot(trips, "a", b));
});
test("conditional ETag matches only a defined exact version", () => {
  assert.equal(versionEtag(0), '"0"');
  assert.equal(matchesTripEtag('"0"', 0), true);
  assert.equal(matchesTripEtag('"0"', 1), false);
  assert.equal(matchesTripEtag(null, 0), false);
  assert.equal(matchesTripEtag('"0"', undefined), false);
});
