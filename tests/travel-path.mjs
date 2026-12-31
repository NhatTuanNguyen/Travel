import { test } from "node:test";
import assert from "node:assert/strict";
import {
  navigateTravel,
  travelPath,
  validTravelPath,
  validWorkspacePath,
} from "../app/lib/travel-path.ts";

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

test("imperative in-shell navigation changes history, not the document", () => {
  const calls = [];
  const mockWindow = {
    location: { pathname: "/trips" },
    history: {
      pushState: (_, __, path) => {
        calls.push(["push", path]);
        mockWindow.location.pathname = path;
      },
      replaceState: (_, __, path) => {
        calls.push(["replace", path]);
        mockWindow.location.pathname = path;
      },
    },
    scrollTo: ({ top }) => calls.push(["scroll", top]),
  };
  const oldWindow = globalThis.window;
  globalThis.window = mockWindow;
  try {
    assert.equal(navigateTravel("/trips/a/itinerary"), true);
    assert.equal(navigateTravel("/trips/a/itinerary"), true); // no duplicate history entry
    assert.equal(navigateTravel("/trips", true), true);
    assert.equal(navigateTravel("/admin"), true);
    assert.equal(navigateTravel("/feedback"), true);
    for (const href of [
      "https://example.invalid/trips",
      "//trips",
      "/login",
      "/admin/unknown",
      "/trips/a/itinerary?unexpected=1",
      "/trips/a/itinerary#hash",
      "/trips/../today",
      "/trips/./today",
      "/trips/a%2Fb/today",
      "/trips/a%5Cb/today",
      "/trips/%ZZ/album",
    ])
      assert.equal(navigateTravel(href), false, href);
    assert.deepEqual(calls, [
      ["push", "/trips/a/itinerary"],
      ["scroll", 0],
      ["replace", "/trips"],
      ["scroll", 0],
      ["push", "/admin"],
      ["scroll", 0],
      ["push", "/feedback"],
      ["scroll", 0],
    ]);
  } finally {
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});

test("shared workspace accepts only canonical admin/feedback sections", () => {
  for (const p of ["/admin", "/admin/users", "/admin/trips", "/admin/demo-trips", "/admin/feedback", "/admin/settings", "/feedback"])
    assert.equal(validWorkspacePath(travelPath(p)), true, p);
  for (const p of ["/admin/unknown", "/admin/youtube", "/youtube", "/admin/users/extra", "/feedback/extra", "/admin%2Fusers", "/login", "/api/admin/session"])
    assert.equal(validWorkspacePath(travelPath(p)), false, p);
});
