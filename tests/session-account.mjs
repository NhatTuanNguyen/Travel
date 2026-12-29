import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionTokenForAccount } from "../app/lib/supabase/session-account.ts";

test("cached protected UI only uses access token from the account it represents", () => {
  const session = { user: { id: "user-a" }, access_token: "token-a" };
  assert.equal(sessionTokenForAccount(session, "user-a"), "token-a");
  assert.equal(sessionTokenForAccount(session, "user-b"), null);
  assert.equal(sessionTokenForAccount(session, ""), null);
  assert.equal(sessionTokenForAccount(null, "user-a"), null);
  assert.equal(sessionTokenForAccount(undefined, "user-a"), null);
  assert.equal(sessionTokenForAccount({ user: { id: "user-a" } }, "user-a"), null);
  assert.equal(sessionTokenForAccount({ user: { id: "user-a" }, access_token: "" }, "user-a"), null);
});
