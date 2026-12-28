import { test, expect } from "@playwright/test";
import { WRITE_DEADLINE_MS } from "../app/lib/api/deadline";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

test("stalled native password request releases busy UI without retry or late auth, then OTP works", async ({
  page,
  context,
}) => {
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  const matchPassword = (url: URL) =>
    url.origin === mockOrigin &&
    url.pathname === "/auth/v1/token" &&
    url.searchParams.get("grant_type") === "password";
  const release = Promise.withResolvers<void>();
  let attempts = 0;
  await page.route(matchPassword, async (route) => {
    attempts++;
    // Simulate an upstream connection that never sends headers. The browser
    // should abort it at the app's real deadline, not a shorter test-only limit.
    await release.promise;
    await route.abort().catch(() => {});
  });
  try {
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill("lan@example.invalid");
    await page
      .getByLabel("Mật khẩu", { exact: true })
      .fill("Fixture-only-wrong-password!");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Đang xử lý…" }),
    ).toBeDisabled();
    await expect.poll(() => attempts).toBe(1);
    await page.getByLabel("Mật khẩu", { exact: true }).press("Enter");
    await expect(page.locator(".login-card [role=alert]")).toContainText(
      "Chưa thể xác nhận",
      {
        timeout: WRITE_DEADLINE_MS + 15_000,
      },
    );
    await expect(
      page.getByRole("button", { name: "Đăng nhập", exact: true }),
    ).toBeEnabled();
    expect(attempts).toBe(1);
    const protectedPage = await context.request.get(appOrigin + "/profile", {
      maxRedirects: 0,
    });
    expect(protectedPage.status()).toBe(307);
  } finally {
    release.resolve();
    await page.unroute(matchPassword);
  }

  // Recovery is user-initiated: the alternative sends exactly one normal OTP,
  // without the failed password call updating local auth state later.
  await page
    .getByRole("button", { name: "Gửi mã đăng nhập", exact: true })
    .click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(/\/trips$/);
  expect(attempts).toBe(1);
});

for (const scenario of ["stall", "rate"] as const) {
  test(`server auth ${scenario} preserves a clear error instead of redirecting to login`, async ({
    page,
    context,
  }) => {
    await context.route("**/*", (route) =>
      [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
        ? route.continue()
        : route.abort(),
    );
    await page.goto("/login");
    await page
      .getByLabel("Email", { exact: true })
      .fill(`server-${scenario}@example.invalid`);
    await page
      .getByRole("button", { name: "Gửi mã đăng nhập", exact: true })
      .click();
    await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
    const response = page.waitForResponse(
      (r) =>
        r.url() === appOrigin + "/trips" && r.request().isNavigationRequest(),
      { timeout: 45_000 },
    );
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    expect((await response).status()).toBe(scenario === "stall" ? 503 : 429);
    await expect(page.locator("body")).toContainText(
      scenario === "stall"
        ? "Không thể kết nối dịch vụ đăng nhập"
        : "Dịch vụ đăng nhập đang giới hạn yêu cầu",
    );
    await expect(page).toHaveURL(/\/trips$/);
    const email = `server-${scenario}@example.invalid`;
    const fixtureHeaders = { apikey: "sb_publishable_e2e_fixture" };
    expect(
      (
        await context.request.post(mockOrigin + "/auth/v1/otp", {
          data: { email },
          headers: fixtureHeaders,
        })
      ).ok(),
    ).toBe(true);
    const tokenResponse = await context.request.post(
      mockOrigin + "/auth/v1/verify",
      {
        data: { email, token: "123456", type: "email" },
        headers: fixtureHeaders,
      },
    );
    expect(tokenResponse.ok()).toBe(true);
    const { access_token } = await tokenResponse.json();
    const apiResponse = await context.request.get(appOrigin + "/api/trips", {
      headers: { Authorization: "Bearer " + access_token },
      timeout: 45_000,
    });
    expect(apiResponse.status()).toBe(scenario === "stall" ? 503 : 429);
  });
}
