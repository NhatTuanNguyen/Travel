import { test } from "node:test";
import assert from "node:assert/strict";
import { travelPath, validTravelPath } from "../app/lib/travel-path.ts";

test("persistent shell only renders recognized travel routes", () => {
  for (const path of [
    "/trips",
    "/trips/a/today",
    "/trips/a/itinerary",
    "/trips/a/album",
    "/trips/a/pose",
    "/trips/a/expenses",
    "/trips/a/members",
    "/trips/a/checklist",
    "/trips/a/summary",
    "/profile",
    "/settings",
    "/invite/token",
  ])
    assert.ok(validTravelPath(travelPath(path)), path);
  for (const path of [
    "/",
    "/login",
    "/trips/a",
    "/trips/a/unknown",
    "/trips/a/today/extra",
    "/invite",
    "/profile/extra",
    "/api/trips",
    "/trips/%ZZ/album",
  ])
    assert.equal(validTravelPath(travelPath(path)), false, path);
});
