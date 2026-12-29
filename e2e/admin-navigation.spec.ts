import { test, expect, type BrowserContext, type Page } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

const localOnly = (context: BrowserContext) =>
  context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );

async function signIn(page: Page, email: string) {
  await page.goto("/trips");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Tạo chuyến đi" }),
  ).toBeVisible();
}

test("account menu discovers admin only after server verification on mobile and desktop", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  for (const [email, admin, viewport] of [
    ["lan@example.invalid", false, { width: 390, height: 844 }],
    ["admin@example.invalid", true, { width: 1280, height: 800 }],
  ] as const) {
    const context = await browser.newContext({ baseURL: appOrigin, viewport });
    try {
      await localOnly(context);
      const page = await context.newPage();
      const roleCalls: string[] = [];
      page.on("request", (r) => {
        if (new URL(r.url()).pathname.endsWith("/rpc/is_vivu_admin"))
          roleCalls.push(r.url());
      });
      const roleResponse = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname.endsWith("/rpc/is_vivu_admin") && r.ok(),
        { timeout: 120_000 },
      );
      await signIn(page, email);
      expect(await (await roleResponse).json()).toBe(admin);
      const button = page.getByRole("button", { name: "Tài khoản" });
      await button.click();
      const adminLink = page.getByRole("link", {
        name: "Quản trị",
        exact: true,
      });
      if (admin) {
        await expect(adminLink).toBeVisible();
        const before = roleCalls.length;
        for (let i = 0; i < 3; i++) {
          await button.click();
          await button.click();
          expect(await adminLink.isVisible()).toBe(true);
        }
        expect(roleCalls.length).toBe(before);
        await page.getByRole("link", { name: "Cài đặt", exact: true }).click();
        await expect(page).toHaveURL(/\/settings$/);
        await button.click();
        expect(await adminLink.isVisible()).toBe(true);
        expect(roleCalls.length).toBe(before);
        await adminLink.click();
        await expect(page).toHaveURL(/\/admin$/);
      } else {
        await expect(adminLink).toHaveCount(0);
        const before = roleCalls.length;
        await button.click();
        await button.click();
        await expect(adminLink).toHaveCount(0);
        expect(roleCalls.length).toBe(before);
        await expect(page.getByRole("link", { name: "Cài đặt" })).toBeVisible();
        const feedback = page
          .locator(".account-popover")
          .getByRole("link", { name: "Góp ý cho ViVu" });
        await expect(feedback).toBeVisible();
        await feedback.click();
        await expect(page).toHaveURL(/\/feedback$/);
      }
    } finally {
      await context.close();
    }
  }
});
