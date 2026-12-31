import { test, expect, type Page, type BrowserContext } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const videoId = "AbCdEf012_-";
async function mockEmbeddedPlayer(context: BrowserContext, apiAvailable = true) {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if ([appOrigin, mockOrigin].includes(url.origin)) return route.continue();
    if (url.origin === "https://www.youtube-nocookie.com" && url.pathname === "/embed/" + videoId)
      return route.fulfill({ contentType: "text/html", body: "<html><body>Player fixture</body></html>" });
    if (url.origin === "https://www.youtube.com" && url.pathname === "/iframe_api") {
      if (!apiAvailable) return route.abort();
      return route.fulfill({ contentType: "application/javascript", body: `
        window.YT = { Player: class {
          constructor(frame, options) {
            this.frame = frame;
            this.state = 5;
            this.time = Number(new URL(frame.src).searchParams.get("start") || 0);
            this.events = options.events;
            window.__ytFixture = this;
            setTimeout(() => this.events.onReady({target: this}), 0);
          }
          getCurrentTime() { return this.time; }
          getPlayerState() { return this.state; }
          destroy() { this.frame.remove(); }
        }};
        window.onYouTubeIframeAPIReady();
      ` });
    }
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
    await expect(frame).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/" + videoId + "?rel=0&playsinline=1&start=12&enablejsapi=1&origin=" + encodeURIComponent(appOrigin));
    await expect(p.frameLocator('iframe[title="Video YouTube"]').getByText("Player fixture")).toBeVisible();
    await expect(frame).toHaveAttribute("allowfullscreen", "");
    await expect(p.getByText("Sẵn sàng", { exact: true })).toBeVisible();
    await p.evaluate(() => {
      const player = (window as unknown as { __ytFixture: {state:number;time:number;events:{onStateChange:(event:unknown)=>void}} }).__ytFixture;
      player.time = 61; player.state = 1; player.events.onStateChange({target:player,data:1});
    });
    const resume = p.getByLabel(/Mốc tiếp tục/);
    await expect(resume).toHaveValue("1:01");
    await expect(p.getByText("Đang phát", {exact:true})).toBeVisible();
    await p.evaluate(() => {
      const player = (window as unknown as { __ytFixture: {state:number;events:{onStateChange:(event:unknown)=>void}} }).__ytFixture;
      player.state = 3; player.events.onStateChange({target:player,data:3});
    });
    await expect(p.getByText("Luồng phát bị gián đoạn", {exact:true})).toBeVisible({timeout:20_000});
    await p.getByRole("button", {name:"Tiếp tục từ mốc"}).click();
    await expect(frame).toHaveAttribute("src", /start=61&enablejsapi=1/);
    await expect(p.getByText("Sẵn sàng", {exact:true})).toBeVisible();
    await p.evaluate(() => {
      const player = (window as unknown as { __ytFixture: {events:{onError:(event:unknown)=>void}} }).__ytFixture;
      player.events.onError({target:player,data:5});
    });
    await expect(p.getByText("Trình phát HTML5 không phát được luồng video.", {exact:true})).toBeVisible();
    await resume.fill("1:08");
    await p.getByRole("button", {name:"Tiếp tục từ mốc"}).click();
    await expect(frame).toHaveAttribute("src", /start=68&enablejsapi=1/);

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
    await expect(frame).toHaveAttribute("src", /start=68&enablejsapi=1/);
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

test("native embed remains available with blocked API and can resume manually", async ({page,context})=>{
  await mockEmbeddedPlayer(context,false);
  await page.goto("/admin/youtube");
  await signIn(page,"admin@example.invalid");
  await page.getByLabel("Link YouTube").fill("https://youtu.be/"+videoId);
  await page.getByRole("button",{name:"Xem video"}).click();
  const frame=page.locator('iframe[title="Video YouTube"]');
  await expect(frame).toBeVisible();
  await expect(page.getByText("Không theo dõi được trạng thái",{exact:true})).toBeVisible();
  const resume=page.getByLabel(/Mốc tiếp tục/);
  await resume.fill("1:99");
  await page.getByRole("button",{name:"Tiếp tục từ mốc"}).click();
  await expect(page.getByText("Nhập số giây hoặc phút:giây hợp lệ, ví dụ 1:00.",{exact:true})).toBeVisible();
  await resume.fill("1:00");
  await page.getByRole("button",{name:"Tiếp tục từ mốc"}).click();
  await expect(frame).toHaveAttribute("src",/start=60&enablejsapi=1/);
});
