import { test } from "node:test";
import assert from "node:assert/strict";
import { safeReturnTo, loginPath, authErrorMessage, profileName, profileAvatar } from "../app/lib/supabase/auth-flow.ts";

test("allow only known ViVu return destinations", () => {
  for (const url of ["/trips", "/trips/abc-123/expenses", "/trips/abc-123/pose", "/trips/abc-123/album", "/invite/aBc_1", "/profile", "/settings"]) assert.equal(safeReturnTo(url), url);
  for (const url of ["https://evil.example", "//evil.example", "/\\evil", "/%2f%2fevil", "/trips?next=//evil", "/trips/../login", "/trips/x/unknown", "/invite/x/extra", "/api/travel", "", null, undefined]) assert.equal(safeReturnTo(url), "/trips");
  assert.equal(loginPath("/invite/abc"), "/login?next=%2Finvite%2Fabc");
});
test("OTP errors give actionable guidance without provider internals", () => {
  assert.match(authErrorMessage({ code: "over_email_send_rate_limit" }), /giới hạn/);
  assert.match(authErrorMessage({ code: "otp_expired" }), /hết hạn/);
  assert.match(authErrorMessage({ code: "email_address_not_authorized" }), /chưa được phép/);
  assert.doesNotMatch(authErrorMessage({ message: "internal sensitive error" }), /internal/);
});
test("account display metadata is bounded and avatar is allowlisted", () => {
  assert.equal(profileName({ full_name: "  Lan Nguyen " }, "lan@example.com"), "Lan Nguyen");
  assert.equal(profileName({ display_name: "New", full_name: "Old" }), "New");
  assert.equal(profileName({ display_name: 123 }, "minh@example.com"), "minh");
  assert.equal(profileName({ display_name: "x".repeat(200) }).length, 80);
  assert.equal(profileAvatar({ vivu_avatar: "✈️" }), "✈️");
  assert.equal(profileAvatar({ vivu_avatar: "https://unknown.example/a" }), "");
});
