import { expect, test } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

test("mobile gallery uses local real photos, selected pose, own upload and source credits", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ["camera"],
  });
  try {
    const external: string[] = [];
    let observeCameraNetwork = false;
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if ([appOrigin, mockOrigin].includes(new URL(url).origin)) return route.continue();
      // An itinerary can load its own map before this camera journey.
      if (observeCameraNetwork) external.push(url);
      return route.abort();
    });
    const page = await context.newPage();
    const refs = new Set<string>();
    page.on("request", (r) => {
      const url = new URL(r.url());
      if (url.pathname.startsWith("/poses/photos/") && !url.pathname.endsWith("-thumb.webp"))
        refs.add(url.pathname);
    });
    await page.goto(appOrigin + "/trips");
    await page.getByLabel("Email", { exact: true }).fill("an@example.invalid");
    await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
    await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Tên chuyến đi").fill("Photo reference test");
    await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page).toHaveURL(/\/itinerary$/);
    await page.getByRole("link", { name: "Album", exact: true }).click();
    await expect(page).toHaveURL(/\/album$/);
    await expect(page.locator('iframe[title="Bản đồ điểm đến"]')).toHaveCount(0);
    observeCameraNetwork = true;
    await page.getByRole("link", { name: "Mở camera Pose Overlay" }).click();

    const gallery = page.getByTestId("pose-photo-gallery");
    const overlay = page.getByTestId("pose-overlay").locator("img");
    await expect(gallery.getByRole("button", { name: /^Mẫu ảnh:/ })).toHaveCount(8);
    await expect(gallery.locator("img")).toHaveCount(8);
    for (const thumb of await gallery.locator("img").all()) {
      await expect(thumb).toHaveAttribute("width", "156");
      await expect(thumb).toHaveAttribute("height", "208");
    }
    for (const old of ["Biển", "Quán cafe", "Đường phố", "Cặp đôi"])
      await expect(gallery.getByRole("button", { name: old, exact: true })).toHaveCount(0);
    await expect(gallery.getByRole("button", { name: "Mẫu ảnh: Cafe nhẹ nhàng" })).toHaveAttribute("aria-pressed", "true");
    await expect(overlay).toHaveAttribute("src", "/poses/photos/quiet-cafe.webp");
    await expect.poll(() => overlay.evaluate((im: HTMLImageElement) => [im.naturalWidth, im.naturalHeight])).toEqual([810, 1080]);
    expect([...refs]).toEqual(["/poses/photos/quiet-cafe.webp"]);

    await page.getByRole("button", { name: "Bật camera" }).click();
    await expect.poll(() => page.locator("video").evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
    await expect(page.getByTestId("pose-overlay")).toHaveCSS("opacity", "0.4");
    const geometry = await gallery.evaluate((g) => ({
      width: g.clientWidth, scroll: g.scrollWidth,
    }));
    expect(geometry.scroll).toBeGreaterThan(geometry.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: "test-results/pose-photo-gallery-mobile.png" });

    const beach = gallery.getByRole("button", { name: "Mẫu ảnh: Ngắm biển" });
    await beach.click();
    await expect(beach).toHaveAttribute("aria-pressed", "true");
    await expect(overlay).toHaveAttribute("src", "/poses/photos/sea-gaze.webp");
    await expect.poll(() => overlay.evaluate((im: HTMLImageElement) => [im.naturalWidth, im.naturalHeight])).toEqual([810, 1080]);
    expect(refs.has("/poses/photos/sea-gaze.webp")).toBe(true);
    expect(refs.size).toBe(2);

    await page.getByText("Nguồn ảnh", { exact: true }).click();
    await expect(page.getByRole("link", { name: "Cafe nhẹ nhàng", exact: true })).toHaveAttribute("href", /pexels\.com\/photo\//);
    await expect(page.getByRole("link", { name: "Pexels License", exact: true })).toHaveCount(6);
    await expect(page.getByRole("link", { name: "CC0 1.0", exact: true })).toHaveCount(2);
    await page.getByText("Nguồn ảnh", { exact: true }).click();
    for (const [name, src] of [["Cặp đôi dạo phố", "couple-seoul"], ["Cặp đôi bên biển", "couple-beach"]]) {
      const couple = gallery.getByRole("button", { name: "Mẫu ảnh: " + name });
      await couple.click();
      await expect(couple).toHaveAttribute("aria-pressed", "true");
      await expect(overlay).toHaveAttribute("src", `/poses/photos/${src}.webp`);
      await expect.poll(() => overlay.evaluate((im: HTMLImageElement) => [im.naturalWidth, im.naturalHeight])).toEqual([810, 1080]);
    }
    expect(refs.size).toBe(4);
    const windowPose = gallery.getByRole("button", { name: "Mẫu ảnh: Bên cửa sổ Seoul" });
    await windowPose.click();
    await expect(overlay).toHaveAttribute("src", "/poses/photos/window-seoul.webp");
    await expect.poll(() => overlay.evaluate((im: HTMLImageElement) => [im.naturalWidth, im.naturalHeight])).toEqual([810, 1080]);

    // The personal upload remains first-class, and the gallery can restore a
    // real reference afterwards without reloading the camera.
    const image = await page.evaluate(() => {
      const c = document.createElement("canvas"); c.width = 10; c.height = 10;
      c.getContext("2d")!.fillRect(0, 0, 10, 10);
      return c.toDataURL("image/png").split(",")[1];
    });
    await page.getByLabel("Tải ảnh mẫu").setInputFiles({
      name: "my-pose.png", mimeType: "image/png", buffer: Buffer.from(image, "base64"),
    });
    await expect(overlay).toHaveAttribute("src", /^blob:/);
    await expect(page.getByText("Đang dùng ảnh của bạn")).toBeVisible();
    const steps = gallery.getByRole("button", { name: "Mẫu ảnh: Ngồi trên sân thượng" });
    await steps.click();
    await expect(steps).toHaveAttribute("aria-pressed", "true");
    await expect(overlay).toHaveAttribute("src", "/poses/photos/seoul-rooftop.webp");
    await expect.poll(() => overlay.evaluate((im: HTMLImageElement) => [im.naturalWidth, im.naturalHeight])).toEqual([810, 1080]);

    const focus = page.getByRole("button", { name: "Chế độ tập trung" });
    await focus.click();
    await expect(gallery).toBeHidden();
    await expect(overlay).toHaveAttribute("src", "/poses/photos/seoul-rooftop.webp");
    await focus.click();
    await expect(gallery).toBeVisible();

    const shutter = page.getByRole("button", { name: "Chụp ảnh" });
    for (const [width, height] of [[320, 568], [844, 390]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect.poll(async () => {
        const box = await shutter.boundingBox();
        return box ? box.y + box.height : Infinity;
      }).toBeLessThanOrEqual(height + 1);
      const box = (await shutter.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: "test-results/pose-photo-gallery-landscape.png" });
    expect(external).toEqual([]);
  } finally {
    await context.close();
  }
});
