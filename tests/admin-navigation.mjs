import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adminSection,
  adminSections,
  adminPath,
} from "../app/lib/admin/navigation.ts";
import { safeReturnTo } from "../app/lib/supabase/auth-flow.ts";
test("Admin uses one explicit section allowlist and safe sign-in return paths", () => {
  for (const section of adminSections) {
    const path = adminPath(section);
    assert.equal(adminSection(path), section);
    assert.equal(safeReturnTo(path), path);
  }
  for (const path of [
    "/admin/unknown",
    "/admin/youtube",
    "/youtube",
    "/admin/users/extra",
    "/admin/%2fusers",
    "/admin/../users",
    "/admin?next=evil",
    "/trips",
    "https://evil.test/admin",
  ]) {
    assert.equal(adminSection(path), undefined);
  }
});
