import { test } from "node:test";
import assert from "node:assert/strict";
import {
  needFullList,
  travelReadMode,
  reuseWorkspaceRoute,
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
    { lastFullAt: 0 },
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

test("read-only demo reuses only a fresh, verified same-account private list", () => {
  const demo = { ...base, root: "demo-trip", id: "dalat" };
  assert.equal(travelReadMode(demo, false), "none");
  for (const patch of [
    { loaded: false },
    { lastFullAt: 0 },
    { user: "minh" },
    { requested: 2 },
    { now: 1000 + FULL_LIST_INTERVAL_MS },
  ]) {
    assert.equal(travelReadMode({ ...demo, ...patch }, false), "list");
  }
  assert.equal(
    travelReadMode({ ...base, root: "trips", id: undefined }, false),
    "list",
  );
  assert.equal(travelReadMode({ ...base, root: "invite" }, false), "list");
  assert.equal(travelReadMode({ ...base, root: "profile" }, false), "none");
  assert.equal(travelReadMode({ ...base, root: "settings" }, false), "none");
  assert.equal(travelReadMode(base, true), "snapshot");
  assert.equal(travelReadMode({ ...base, requested: 2 }, true), "list");
});

test("soft workspace return reuses verified snapshots, direct or stale entry does not", () => {
  const state = { root: "trips", id: undefined, now: 2000, verifiedAt: 1000, lastFullAt: 1000 };
  for (const root of ["trips", "demo-trip", "profile", "settings", "admin", "feedback"])
    assert.equal(reuseWorkspaceRoute({ ...state, root }), true);
  assert.equal(reuseWorkspaceRoute({ ...state, verifiedAt: 0 }), false);
  assert.equal(reuseWorkspaceRoute({ ...state, lastFullAt: 0 }), false);
  assert.equal(reuseWorkspaceRoute({ ...state, now: 121000 }), false);
  assert.equal(reuseWorkspaceRoute({ ...state, id: "a" }), false);
  assert.equal(reuseWorkspaceRoute({ ...state, root: "invite" }), false);
  assert.equal(travelReadMode({ ...base, root: "admin" }, false), "none");
  assert.equal(travelReadMode({ ...base, root: "feedback" }, false), "none");
});
