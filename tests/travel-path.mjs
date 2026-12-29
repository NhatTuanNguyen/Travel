import { test } from "node:test";
import assert from "node:assert/strict";
import { travelPath, validTravelPath } from "../app/lib/travel-path.ts";

test("persistent shell only renders recognized travel routes", () => {
  for (const path of [
    "/trips",
    "/demo-trip/dalat/itinerary",
    "/demo-trip/dalat/today",
    "/demo-trip/dalat/expenses",
    "/demo-trip/dalat/members",
    "/demo-trip/dalat/album",
    "/demo-trip/dalat/checklist",
    "/demo-trip/dalat/summary",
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
    "/demo-trip/dalat/pose",
    "/demo-trip/other/itinerary",
    "/demo-trip/dalat",
    "/demo-trip/dalat/expenses/extra",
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
