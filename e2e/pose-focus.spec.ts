import { expect, test } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

test("focused camera fills phone viewport, preserves controls and captures without grid", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    permissions: ["camera"],
  });
  try {
    await context.route("**/*", (route) =>
      [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
        ? route.continue() : route.abort(),
    );
    const page = await context.newPage();
    // A real MediaStream with deterministic solid pixels makes a leaked grid
    // detectable in the exported PNG, independent of fake-camera animation.
    await page.addInitScript(() => {
      type Fixture = { canvas: HTMLCanvasElement; track: MediaStreamTrack; timer: number };
      const w = window as Window & { poseFixture?: Fixture };
      navigator.mediaDevices.getUserMedia = async () => {
        if (w.poseFixture) clearInterval(w.poseFixture.timer);
        const canvas = document.createElement("canvas");
        canvas.width = 480;
        canvas.height = 640;
        const draw = () => {
          const ctx = canvas.getContext("2d")!;
          ctx.fillStyle = "#207040";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          // In the landscape stream the marked edges must be excluded by
          // the later portrait 3:4 crop.
          if (canvas.width > canvas.height) {
            ctx.fillStyle = "#e02020";
            ctx.fillRect(0, 0, 100, canvas.height);
            ctx.fillRect(canvas.width - 100, 0, 100, canvas.height);
          }
        };
        draw();
        const stream = canvas.captureStream(15);
        const timer = window.setInterval(draw, 100);
        w.poseFixture = { canvas, track: stream.getVideoTracks()[0], timer };
        return stream;
      };
    });

    await page.goto(appOrigin + "/trips");
    await page.getByLabel("Email", { exact: true }).fill("an@example.invalid");
    await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
    await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Tên chuyến đi").fill("Camera focus test");
    await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page).toHaveURL(/\/itinerary$/);
    await page.getByRole("link", { name: "Album", exact: true }).click();
    await page.getByRole("link", { name: "Mở camera Pose Overlay" }).click();
    // A delayed permission response must not start camera after cancel.
    await page.evaluate(() => {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        navigator.mediaDevices.getUserMedia = original;
        const stream = await original(constraints);
        await new Promise<void>((resolve) => {
          window.addEventListener("fixture-camera-permission", () => resolve(), { once: true });
        });
        return stream;
      };
    });
    await page.getByRole("button", { name: "Bật camera" }).click();
    await expect(page.getByRole("button", { name: "Hủy mở camera" })).toBeVisible();
    await page.getByRole("button", { name: "Hủy mở camera" }).click();
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-camera-permission")));
    await expect.poll(() => page.evaluate(() =>
      (window as Window & { poseFixture?: { track: MediaStreamTrack } }).poseFixture?.track.readyState,
    )).toBe("ended");
    // A rejected high-resolution request must not start a second camera
    // request after the user already cancelled the permission flow.
    await page.evaluate(() => {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      const w = window as Window & { fallbackCalls?: number };
      w.fallbackCalls = 0;
      navigator.mediaDevices.getUserMedia = (constraints) => {
        w.fallbackCalls = (w.fallbackCalls ?? 0) + 1;
        if (w.fallbackCalls > 1) return original(constraints);
        return new Promise((_, reject) => {
          window.addEventListener("fixture-camera-overconstrained", () => {
            reject(new DOMException("Unsupported resolution", "OverconstrainedError"));
          }, { once: true });
        });
      };
      window.addEventListener("fixture-camera-restore", () => {
        navigator.mediaDevices.getUserMedia = original;
      }, { once: true });
    });
    await page.getByRole("button", { name: "Bật camera" }).click();
    await expect.poll(() => page.evaluate(() => (window as Window & { fallbackCalls?: number }).fallbackCalls)).toBe(1);
    await page.getByRole("button", { name: "Hủy mở camera" }).click();
    expect(await page.evaluate(async () => {
      window.dispatchEvent(new Event("fixture-camera-overconstrained"));
      // Wait for the promise rejection and subsequent fallback continuation.
      await new Promise((resolve) => setTimeout(resolve, 0));
      const calls = (window as Window & { fallbackCalls?: number }).fallbackCalls;
      window.dispatchEvent(new Event("fixture-camera-restore"));
      return calls;
    })).toBe(1);
    // Acquired hardware must also stop immediately while optional resolution
    // constraints are unresolved (not merely when getUserMedia returns).
    await page.evaluate(() => {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        navigator.mediaDevices.getUserMedia = original;
        const stream = await original(constraints);
        const track = stream.getVideoTracks()[0];
        track.getCapabilities = () => ({ width: { min: 480, max: 960 }, height: { min: 640, max: 1280 } });
        track.applyConstraints = () => new Promise<void>((resolve) => {
          window.addEventListener("fixture-camera-resolution", () => resolve(), { once: true });
        });
        return stream;
      };
    });
    await page.getByRole("button", { name: "Bật camera" }).click();
    await expect(page.getByRole("button", { name: "Hủy mở camera" })).toBeVisible();
    await expect.poll(() => page.evaluate(() =>
      (window as Window & { poseFixture?: { track: MediaStreamTrack } }).poseFixture?.track.readyState,
    )).toBe("live");
    await page.getByRole("button", { name: "Hủy mở camera" }).click();
    await expect.poll(() => page.evaluate(() =>
      (window as Window & { poseFixture?: { track: MediaStreamTrack } }).poseFixture?.track.readyState,
    )).toBe("ended");
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-camera-resolution")));
    await page.getByRole("button", { name: "Bật camera" }).click();
    const video = page.locator("video");
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(480);
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoHeight)).toBe(640);

    const stage = page.getByTestId("pose-stage");
    const frame = page.locator(".pose-frame");
    const overlay = page.getByTestId("pose-overlay");
    const grid = page.getByRole("button", { name: "Lưới căn ảnh 3 × 3" });
    const focus = page.getByRole("button", { name: "Chế độ tập trung" });
    const shutter = page.getByRole("button", { name: "Chụp ảnh" });
    const opacity = page.getByRole("slider", { name: /Độ mờ/ });
    await expect(opacity).toHaveValue("40");
    await opacity.focus();
    await opacity.press("ArrowRight");
    await expect(opacity).toHaveValue("41");
    // A wide user reference should fill the *actual camera frame* without
    // stretching; zooming out must recover all pixels of the original upload.
    const upload = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 40;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ff00fe";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await page.getByLabel("Tải ảnh mẫu").setInputFiles({
      name: "panorama.png", mimeType: "image/png", buffer: Buffer.from(upload, "base64"),
    });
    const image = overlay.locator("img");
    await expect(image).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(320);
    async function geometry() {
      return image.evaluate((el: HTMLImageElement) => {
        const b = el.getBoundingClientRect();
        const parent = el.closest(".pose-frame")!.getBoundingClientRect();
        return {
          aspect: b.width / b.height,
          widthRatio: b.width / parent.width,
          heightRatio: b.height / parent.height,
        };
      });
    }
    await expect.poll(async () => (await geometry()).widthRatio).toBeGreaterThan(10);
    expect((await geometry()).heightRatio).toBeCloseTo(1, 2);
    expect((await geometry()).aspect).toBeCloseTo(8, 2);
    await stage.focus();
    for (let i = 0; i < 8; i++) await stage.press("-");
    await expect.poll(async () => (await geometry()).widthRatio).toBeLessThanOrEqual(1.01);
    expect((await geometry()).heightRatio).toBeLessThan(.1);
    expect((await geometry()).aspect).toBeCloseTo(8, 2);
    await page.getByRole("button", { name: "Reset" }).click();
    await expect.poll(async () => (await geometry()).widthRatio).toBeGreaterThan(10);
    // Resize the live synthetic camera source independently of the viewport.
    // The composition remains 3:4 while the available capture pixels change.
    const resizeCamera = async (width: number, height: number) => {
      await page.evaluate(({ width, height }) => {
        const fixture = (window as Window & { poseFixture?: { canvas: HTMLCanvasElement } }).poseFixture!;
        fixture.canvas.width = width;
        fixture.canvas.height = height;
      }, { width, height });
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(width);
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoHeight)).toBe(height);
      await expect.poll(async () => {
        const b = (await frame.boundingBox())!;
        return Math.abs(b.width / b.height - .75);
      }).toBeLessThan(.015);
      await expect.poll(async () => Math.abs((await geometry()).widthRatio - 8 / .75)).toBeLessThan(.03);
      expect((await geometry()).aspect).toBeCloseTo(8, 2);
    };
    await resizeCamera(640, 480);
    await expect(page.locator(".pose-resolution")).toHaveText("360 × 480");
    // Keep a landscape source while the viewport remains portrait.
    // This simulates a browser exposing 16:9/landscape sensor pixels even
    // when the device is upright.

    await expect(grid).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("pose-grid")).toHaveCount(0);
    await grid.click();
    await expect(grid).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("pose-grid")).toBeVisible();
    await page.getByLabel("Định dạng ảnh").selectOption("image/png");
    await page.getByLabel("Hẹn giờ").selectOption("3");
    await stage.focus();
    await stage.press("ArrowRight");
    const offset = () => overlay.evaluate((e) => {
      const style = getComputedStyle(e);
      const matrix = new DOMMatrix(style.transform);
      // clientWidth is rounded to an integer, but the fitted camera frame
      // can be fractional after switching layouts.
      return matrix.m41 / Number.parseFloat(style.width);
    });
    await expect.poll(offset).toBeGreaterThan(.01);
    const transform = await overlay.evaluate((e) => e.style.transform);
    const initialOffset = await offset();
    const initialStage = (await stage.boundingBox())!;
    const initialFrame = (await frame.boundingBox())!;

    async function assertFocusLayout(width: number, height: number) {
      await page.setViewportSize({ width, height });
      await expect.poll(async () => (await stage.boundingBox())?.height ?? 0).toBeGreaterThan(height - 5);
      await expect.poll(async () => {
        const b = (await frame.boundingBox())!;
        return Math.abs(b.width / b.height - (width > height ? 4 / 3 : 3 / 4));
      }).toBeLessThan(.015);
      const fitted = (await frame.boundingBox())!;
      const bounds = (await stage.boundingBox())!;
      const guide = (await page.getByTestId("pose-grid").boundingBox())!;
      expect(Math.abs(fitted.width / fitted.height - (width > height ? 4 / 3 : 3 / 4))).toBeLessThan(.015);
      expect(fitted.width).toBeLessThanOrEqual(bounds.width + 1);
      expect(fitted.height).toBeLessThanOrEqual(bounds.height + 1);
      for (const key of ["x", "y", "width", "height"] as const)
        expect(Math.abs(fitted[key] - guide[key])).toBeLessThan(1);
      await expect(shutter).toBeVisible();
      await expect(opacity).toBeVisible();
      const opacityBounds = (await opacity.boundingBox())!;
      expect(opacityBounds.x).toBeGreaterThanOrEqual(0);
      expect(opacityBounds.y).toBeGreaterThanOrEqual(0);
      expect(opacityBounds.x + opacityBounds.width).toBeLessThanOrEqual(width + 1);
      expect(opacityBounds.y + opacityBounds.height).toBeLessThanOrEqual(height + 1);
      expect(opacityBounds.height).toBeGreaterThanOrEqual(44);
      // Native range inputs must actually receive pointer events through the
      // otherwise transparent focus-mode controls panel.
      expect(await opacity.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === element;
      })).toBe(true);
      const shutterBounds = (await shutter.boundingBox())!;
      expect(shutterBounds.x).toBeGreaterThanOrEqual(0);
      expect(shutterBounds.y).toBeGreaterThanOrEqual(0);
      expect(shutterBounds.x + shutterBounds.width).toBeLessThanOrEqual(width + 1);
      expect(shutterBounds.y + shutterBounds.height).toBeLessThanOrEqual(height + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }

    await focus.click();
    await expect(focus).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".pose-screen")).toHaveAttribute("data-focus-mode", "true");
    await expect(page.getByLabel("Định dạng ảnh")).toBeHidden();
    await expect(page.getByRole("button", { name: "Phóng to dáng mẫu" })).toBeHidden();
    await expect(page.getByLabel("Hẹn giờ")).toHaveValue("3");
    await expect(page.getByLabel("Tải ảnh mẫu")).toBeHidden();
    await expect(opacity).toHaveValue("41");
    await expect(overlay).toHaveCSS("opacity", "0.41");
    await expect.poll(() => stage.boundingBox().then((r) => r!.height)).toBeGreaterThan(initialStage.height + 50);
    const focusedFrame = (await frame.boundingBox())!;
    expect(focusedFrame.width * focusedFrame.height).toBeGreaterThanOrEqual(initialFrame.width * initialFrame.height - 1);
    expect(await overlay.evaluate((e) => e.style.transform)).toBe(transform);

    await assertFocusLayout(390, 844); // iPhone-sized portrait
    // A real emulated touch tap on the range changes the same overlay state.
    const portraitSlider = (await opacity.boundingBox())!;
    await page.touchscreen.tap(portraitSlider.x + portraitSlider.width * .8, portraitSlider.y + portraitSlider.height / 2);
    await expect.poll(async () => Number(await opacity.inputValue())).toBeGreaterThan(60);
    const touchValue = await opacity.inputValue();
    await expect(overlay).toHaveCSS("opacity", String(Number(touchValue) / 100));
    await page.screenshot({ path: "test-results/pose-focus-portrait.png" });
    await assertFocusLayout(360, 800); // Android-sized portrait
    await assertFocusLayout(320, 568); // compact portrait
    await assertFocusLayout(568, 320); // compact landscape
    const landscapeSlider = (await opacity.boundingBox())!;
    await page.touchscreen.tap(landscapeSlider.x + landscapeSlider.width * .25, landscapeSlider.y + landscapeSlider.height / 2);
    await expect.poll(async () => Number(await opacity.inputValue())).toBeLessThan(40);
    await opacity.focus();
    await opacity.press("End");
    await expect(opacity).toHaveValue("90");
    await expect(overlay).toHaveCSS("opacity", "0.9");
    await assertFocusLayout(844, 390); // landscape
    await page.screenshot({ path: "test-results/pose-focus-landscape.png" });
    expect(await overlay.evaluate((e) => e.style.transform)).toBe(transform);
    expect(await offset()).toBeCloseTo(initialOffset, 4);
    await grid.click();
    await expect(page.getByTestId("pose-grid")).toHaveCount(0);
    await grid.click();
    await expect(page.getByTestId("pose-grid")).toBeVisible();

    // Escape restores the advanced tools without touching the stream.
    await focus.press("Escape");
    await expect(focus).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByLabel("Định dạng ảnh")).toHaveValue("image/png");
    await expect(opacity).toHaveValue("90");
    await expect(overlay).toHaveCSS("opacity", "0.9");
    await expect(page.getByLabel("Hẹn giờ")).toHaveValue("3");
    expect(await video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(640);
    await focus.click();
    await page.setViewportSize({ width: 390, height: 844 });
    await shutter.click();
    await expect(page.getByTestId("countdown")).toBeVisible();
    await page.getByRole("button", { name: "Hủy hẹn giờ" }).click();
    await expect(page.getByTestId("countdown")).toHaveCount(0);
    await page.getByLabel("Hẹn giờ").selectOption("0");
    await shutter.click();
    const preview = page.getByTestId("clean-preview");
    await expect(preview).toBeVisible();
    await expect(opacity).toHaveCount(0);
    await expect(page.getByTestId("pose-grid")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tải ảnh", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Lưu album" })).toBeVisible();
    await expect(page.locator(".pose-screen")).toHaveAttribute("data-focus-mode", "false");
    const pixels = await preview.evaluate(async (element: HTMLImageElement) => {
      await element.decode();
      const canvas = document.createElement("canvas");
      canvas.width = element.naturalWidth;
      canvas.height = element.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(element, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      // Any white grid or pose artwork in the image would produce a large
      // deviation from the solid camera source, including along grid lines.
      let maxDeviation = 0;
      for (let i = 0; i < data.length; i += 4)
        for (let channel = 0; channel < 3; channel++)
          maxDeviation = Math.max(maxDeviation, Math.abs(data[i + channel] - data[channel]));
      return { width: canvas.width, height: canvas.height, maxDeviation };
    });
    expect(pixels).toMatchObject({ width: 360, height: 480 });
    expect(pixels.maxDeviation).toBeLessThanOrEqual(4);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(async () => {
      const b = (await frame.boundingBox())!;
      return Math.abs(b.width / b.height - .75);
    }).toBeLessThan(.015);
    await page.setViewportSize({ width: 390, height: 844 });

    await expect.poll(() => page.evaluate(() =>
      (window as Window & { poseFixture?: { track: MediaStreamTrack } }).poseFixture?.track.readyState,
    )).toBe("ended");

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Chụp lại" }).click();
    await expect(focus).toHaveAttribute("aria-pressed", "true");
    await expect(opacity).toHaveValue("90");
    await expect(page.getByTestId("pose-grid")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/album$/);
    await expect.poll(() => page.evaluate(() =>
      (window as Window & { poseFixture?: { track: MediaStreamTrack } }).poseFixture?.track.readyState,
    )).toBe("ended");
  } finally {
    await context.close();
  }
});
