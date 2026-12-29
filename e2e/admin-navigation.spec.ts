import { test, expect, type BrowserContext, type Page } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

const localOnly = (context: BrowserContext) =>
  context.route("**/*", route =>
    [appOrigin,mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue() : route.abort(),
  );

async function signIn(page: Page, email: string) {
  await page.goto("/trips");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("button", { name: "Tạo chuyến đi" })).toBeVisible();
}

test("account menu discovers admin only after server verification on mobile and desktop", async ({ browser }) => {
  test.setTimeout(180_000);
  for (const [email,admin,viewport] of [
    ["lan@example.invalid",false,{width:390,height:844}],
    ["admin@example.invalid",true,{width:1280,height:800}],
  ] as const) {
    const context = await browser.newContext({ baseURL: appOrigin, viewport });
    try {
      await localOnly(context);
      const page = await context.newPage();
      await signIn(page,email);
      const session = page.waitForResponse(r=>new URL(r.url()).pathname === "/api/admin/session");
      await page.getByRole("button",{ name:"Tài khoản" }).click();
      expect((await session).status()).toBe(admin ? 200 : 403);
      const adminLink = page.getByRole("link",{ name:"Quản trị", exact:true });
      if (admin) {
        await expect(adminLink).toBeVisible();
        await adminLink.click();
        await expect(page).toHaveURL(/\/admin$/);
      } else {
        await expect(adminLink).toHaveCount(0);
        await expect(page.getByRole("link",{ name:"Cài đặt" })).toBeVisible();
        const feedback = page.locator(".account-popover").getByRole("link", {name:"Góp ý cho ViVu"});
        await expect(feedback).toBeVisible();
        await feedback.click();
        await expect(page).toHaveURL(/\/feedback$/);
      }
    } finally {
      await context.close();
    }
  }
});
