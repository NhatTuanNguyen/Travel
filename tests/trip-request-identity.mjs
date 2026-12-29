import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Exercise actual browser storage entry points in Node, substituting only the
// Supabase browser singleton and the network. The async session lookup models
// account B signing in after account A displayed the action.
const fixture = { session: null, calls: [] };
globalThis.vivuTripRequestFixture = fixture;
const browserMock =
  "data:text/javascript," +
  encodeURIComponent(
    'export const configuration = { mode: "live" }; export const db = { auth: { getSession: async () => ({ data: { session: globalThis.vivuTripRequestFixture.session }, error: null }) } };',
  );
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/app/") && specifier.startsWith(".")) {
      if (specifier === "./supabase/browser")
        return { url: browserMock, shortCircuit: true };
      if (!/\.[mc]?[jt]sx?$/.test(specifier)) {
        return nextResolve(specifier + ".ts", context);
      }
    }
    return nextResolve(specifier, context);
  },
});
const { api, addGuestMembers, leaveTrip, deleteTrip, getTripSnapshot } =
  await import("../app/lib/storage.ts");
hooks.deregister();

test("trip actions cannot silently run under an account different from the displayed one", async () => {
  const oldFetch = globalThis.fetch;
  const accountA = "account-a";
  const accountB = "account-b";
  const trip = { id: "trip-123", version: 7 };
  const actions = [
    [() => api("list", {}, accountA), "GET", "/api/trips"],
    [
      () => api("preview", { token: "invite" }, accountA),
      "GET",
      "/api/invites/invite",
    ],
    [
      () => getTripSnapshot(trip.id, undefined, accountA),
      "GET",
      "/api/trips/trip-123",
    ],
    [
      () => api("join", { token: "invite", member: "guest_1" }, accountA),
      "POST",
      "/api/invites/invite/accept",
    ],
    [
      () => api("invite", { id: trip.id }, accountA),
      "POST",
      "/api/trips/trip-123/invites",
    ],
    [
      () => api("revoke", { id: trip.id }, accountA),
      "DELETE",
      "/api/trips/trip-123/invites/current",
    ],
    [
      () => api("remove", { id: trip.id, member: "member-1" }, accountA),
      "DELETE",
      "/api/trips/trip-123/members/member-1",
    ],
    [() => api("create", { id: trip.id }, accountA), "POST", "/api/travel"],
    [() => api("save", { id: trip.id }, accountA), "POST", "/api/travel"],
    [
      () => addGuestMembers(trip, ["Guest"], accountA),
      "POST",
      "/api/trips/trip-123/members",
    ],
    [
      () => leaveTrip(trip, accountA),
      "DELETE",
      "/api/trips/trip-123/members/me",
    ],
    [() => deleteTrip(trip, accountA), "DELETE", "/api/trips/trip-123"],
  ];

  globalThis.fetch = async (path, init) => {
    fixture.calls.push({ path, ...init });
    return Response.json({ data: null });
  };
  try {
    for (const [action, method, path] of actions) {
      fixture.session = { user: { id: accountB }, access_token: "token-b" };
      fixture.calls.length = 0;
      await assert.rejects(action, { status: 401 }, method + " " + path);
      assert.equal(
        fixture.calls.length,
        0,
        "must never send a stale write or read",
      );
      fixture.session = { user: { id: accountA }, access_token: "token-a" };
      await action();
      assert.equal(fixture.calls.length, 1);
      assert.equal(fixture.calls[0].path, path);
      assert.equal(fixture.calls[0].method, method);
      assert.equal(fixture.calls[0].headers.Authorization, "Bearer token-a");
    }
    // Missing an actor is also not allowed to fall back to the active session.
    fixture.calls.length = 0;
    await assert.rejects(api("invite", { id: trip.id }), { status: 401 });
    assert.equal(fixture.calls.length, 0);
  } finally {
    globalThis.fetch = oldFetch;
  }
});
