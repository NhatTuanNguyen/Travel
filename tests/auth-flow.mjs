import { test } from "node:test";
import assert from "node:assert/strict";
import { safeReturnTo, loginPath, authErrorMessage, profileName, profileAvatar, resetPasswordPath, validNewPassword, passwordAuthErrorMessage, emailVerificationAccepted } from "../app/lib/supabase/auth-flow.ts";

test("allow only known ViVu return destinations", () => {
  for (const url of ["/trips", "/demo-trip/dalat/itinerary", "/demo-trip/dalat/expenses", "/trips/abc-123/expenses", "/trips/abc-123/pose", "/trips/abc-123/album", "/invite/aBc_1", "/profile", "/settings", "/feedback", "/admin", "/admin/feedback", "/admin/demo-trips"]) assert.equal(safeReturnTo(url), url);
  for (const url of ["/demo-trip/dalat/pose", "/demo-trip/other/expenses", "/demo-trip/dalat/../expenses", "https://evil.example", "//evil.example", "/\\evil", "/%2f%2fevil", "/trips?next=//evil", "/trips/../login", "/trips/x/unknown", "/invite/x/extra", "/api/travel", "/admin/unknown", "/admin/youtube", "/youtube", "/admin/../trips", "/admin%2ffeedback", "/admin?next=//evil.example", "", null, undefined]) assert.equal(safeReturnTo(url), "/trips");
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

test("password reset destinations stay on known app paths", () => {
  assert.equal(resetPasswordPath("/invite/abc123"), "/reset-password?next=%2Finvite%2Fabc123");
  assert.equal(resetPasswordPath("https://evil.example"), "/reset-password?next=%2Ftrips");
  assert.equal(safeReturnTo("/reset-password"), "/trips");
});
test("password validation and auth errors do not reveal existing accounts", () => {
  assert.equal(validNewPassword("1234567"), false);
  assert.equal(validNewPassword("SafePass123!"), true);
  assert.equal(validNewPassword("a".repeat(257)), false);
  assert.equal(
    passwordAuthErrorMessage({ code: "invalid_credentials" }, "signin"),
    passwordAuthErrorMessage({ code: "email_not_confirmed" }, "signin"),
  );
  assert.equal(emailVerificationAccepted({ code: "user_already_exists" }), true);
  assert.equal(emailVerificationAccepted({ code: "user_not_found" }), true);
  assert.equal(emailVerificationAccepted({ code: "over_request_rate_limit" }), false);
  assert.match(passwordAuthErrorMessage({ status: 429 }, "signin"), /quá nhiều/);
  assert.doesNotMatch(passwordAuthErrorMessage({ message: "sensitive internal error" }, "reset"), /sensitive/);
});

test("uncertain auth transport failures never imply an account or password change was committed", () => {
  const network = { status: 0, message: "private provider error" };
  assert.match(authErrorMessage(network), /Chưa thể xác nhận/);
  assert.match(passwordAuthErrorMessage(network, "signin"), /Chưa thể xác nhận/);
  assert.match(passwordAuthErrorMessage(network, "signup"), /Chưa thể xác nhận/);
  assert.match(passwordAuthErrorMessage(network, "reset"), /Chưa thể xác nhận mật khẩu đã đổi/);
  assert.doesNotMatch(authErrorMessage(network), /private provider/);
});
