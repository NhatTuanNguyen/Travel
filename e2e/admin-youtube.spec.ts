import { test, expect, type Page, type BrowserContext } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const videoId = "AbCdEf012_-";
async function mockEmbeddedPlayer(context: BrowserContext) {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if ([appOrigin, mockOrigin].includes(url.origin)) return route.continue();
    if (url.origin === "https://www.youtube-nocookie.com" && url.pathname === "/embed/" + videoId)
      return route.fulfill({ contentType: "text/html", body: "<html><body>Player fixture</body></html>" });
    return route.abort();
  });
}
async function signIn(page: Page, email: string) {
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fyoutube/);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
}

test("YouTube viewer requires current admin role and keeps player scoped to visible SPA panel", async ({ page, context, browser }) => {
  test.setTimeout(180_000);
  await mockEmbeddedPlayer(context);
  await page.goto("/admin/youtube");
  await signIn(page, "lan@example.invalid");
  await expect(page.getByRole("heading", { name: "Không có quyền quản trị" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Xem YouTube" })).toHaveCount(0);
  await expect(page.locator('iframe[title="Video YouTube"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: "YouTube", exact: true })).toHaveCount(0);

  const admin = await browser.newContext({ baseURL: appOrigin, viewport: { width: 375, height: 812 } });
  try {
    await mockEmbeddedPlayer(admin);
    const p = await admin.newPage();
    await p.goto("/admin/youtube");
    await signIn(p, "admin@example.invalid");
    await expect(p.getByRole("heading", { name: "Xem YouTube", exact: true })).toBeVisible();
    const input = p.getByLabel("Link YouTube");
    const watch = p.getByRole("button", { name: "Xem video" });
    const frame = p.locator('iframe[title="Video YouTube"]');
    await expect(frame).toHaveCount(0);
    await input.fill("https://evil.example/watch?v=" + videoId);
    await watch.click();
    await expect(p.getByRole("alert").filter({ hasText: "Link không hợp lệ" })).toContainText("Link không hợp lệ");
    await expect(frame).toHaveCount(0);
    const link = "https://youtu.be/" + videoId + "?t=12";
    await input.fill(link);
    await watch.click();
    await expect(frame).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/" + videoId + "?rel=0&playsinline=1&start=12");
    await expect(p.frameLocator('iframe[title="Video YouTube"]').getByText("Player fixture")).toBeVisible();
    await expect(frame).toHaveAttribute("allowfullscreen", "");
    for (const width of [320, 375, 1280]) {
      await p.setViewportSize({ width, height: 812 });
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await p.evaluate(() => { document.documentElement.dataset.youtubeSpa = "persistent"; });
    await p.getByRole("link", { name: "Tổng quan", exact: true }).click();
    await expect(p.getByRole("heading", { name: "Quản trị ViVu", exact: true })).toBeVisible();
    await expect(frame).toHaveCount(0);
    await p.getByRole("link", { name: "YouTube", exact: true }).click();
    await expect(input).toHaveValue(link);
    await expect(frame).toBeVisible();
    expect(await p.evaluate(() => document.documentElement.dataset.youtubeSpa)).toBe("persistent");
    await p.getByRole("button", { name: "Đóng", exact: true }).click();
    await expect(frame).toHaveCount(0);
    await expect(input).toHaveValue("");
    await p.setViewportSize({ width: 375, height: 812 });
    await p.screenshot({ path: "test-results/admin-youtube-375.png" });
    await p.setViewportSize({ width: 1280, height: 850 });
    await p.screenshot({ path: "test-results/admin-youtube-1280.png" });
  } finally {
    await admin.close();
  }
});
