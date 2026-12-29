import { test, expect, type BrowserContext } from "@playwright/test";
const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
async function localOnly(context: BrowserContext) {
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
}

test("mobile pose: real fake-camera capture stays clean and saves only on action", async ({
  browser,
}) => {
  // This scenario includes a real 30s thumbnail timeout and two accounts.
  test.setTimeout(180_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    permissions: ["camera"],
    acceptDownloads: true,
  });
  try {
    await localOnly(context);
    const page = await context.newPage();
    let uploads = 0;
    page.on("request", (r) => {
      if (
        r.method() === "POST" &&
        r.url().includes("/storage/v1/object/vivu-trip-photos/")
      )
        uploads++;
    });
    await page.addInitScript(() => {
      // The helper is for the top-level secure app, not map/error iframes.
      if (window !== window.top || !navigator.mediaDevices?.getUserMedia) return;
      const original = navigator.mediaDevices.getUserMedia.bind(
        navigator.mediaDevices,
      );
      let first = true;
      navigator.mediaDevices.getUserMedia = (constraints) => {
        if (first) {
          first = false;
          return Promise.reject(
            new DOMException("Fixture denied", "NotAllowedError"),
          );
        }
        return original(constraints);
      };
    });
    await page.goto(appOrigin + "/trips");
    await page.getByLabel("Email", { exact: true }).fill("an@example.invalid");
    await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
    await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("textbox", { name: "Tên chuyến đi" })
      .fill("Pose E2E");
    await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page).toHaveURL(/\/itinerary$/);
    const tripUrl = page.url().replace(/\/itinerary$/, "");
    await page.getByRole("link", { name: "Album", exact: true }).click();
    await page.getByRole("link", { name: "Mở camera Pose Overlay" }).click();
    await expect(page).toHaveURL(/\/pose$/);
    await page.getByRole("button", { name: "Bật camera" }).click();
    await expect(page.getByText(/chưa cấp quyền camera/)).toBeVisible();
    await page.getByRole("button", { name: "Bật camera" }).click();
    await expect
      .poll(() =>
        page
          .locator("video")
          .evaluate((v) => (v as HTMLVideoElement).videoWidth),
      )
      .toBeGreaterThan(0);
    await expect(page.getByTestId("pose-overlay")).toHaveCSS("opacity", "0.4");
    const frame = await page.getByTestId("pose-stage").boundingBox();
    expect(frame?.height).toBeGreaterThan(100);
    await page.evaluate(() => {
      (window as Window & { firstTrack?: MediaStreamTrack }).firstTrack = (
        document.querySelector("video")!.srcObject as MediaStream
      ).getVideoTracks()[0];
    });
    await page.getByRole("button", { name: "Chuyển camera" }).click();
    await expect(page.getByText(/Camera trước/)).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as Window & { firstTrack?: MediaStreamTrack }).firstTrack
              ?.readyState,
        ),
      )
      .toBe("ended");
    await expect
      .poll(() =>
        page
          .locator("video")
          .evaluate((v) => (v as HTMLVideoElement).videoWidth),
      )
      .toBeGreaterThan(0);
    const dimensions = await page.evaluate(() => {
      const v = document.querySelector("video")!;
      (window as Window & { fixtureTrack?: MediaStreamTrack }).fixtureTrack = (
        v.srcObject as MediaStream
      ).getVideoTracks()[0];
      return { width: v.videoWidth, height: v.videoHeight };
    });
    // Genuine Chromium touch events: one finger drag then two finger pinch.
    const client = await context.newCDPSession(page);
    const point = {
      x: Math.round(frame!.x + frame!.width / 2),
      y: Math.round(frame!.y + frame!.height / 2),
    };
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ ...point, id: 1 }],
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: point.x + 25, y: point.y + 15, id: 1 }],
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect
      .poll(() =>
        page.getByTestId("pose-overlay").evaluate((e) => {
          const matrix = new DOMMatrix(getComputedStyle(e).transform);
          return [Math.round(matrix.m41), Math.round(matrix.m42)];
        }),
      )
      .toEqual([25, 15]);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [
        { x: point.x - 20, y: point.y, id: 1 },
        { x: point.x + 20, y: point.y, id: 2 },
      ],
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        { x: point.x - 40, y: point.y - 20, id: 1 },
        { x: point.x + 40, y: point.y + 20, id: 2 },
      ],
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect
      .poll(() =>
        page.getByTestId("pose-overlay").evaluate((e) => e.style.transform),
      )
      .toMatch(/scale\((?:[2-9]|1\.[1-9])/);
    const before = await page
      .getByTestId("pose-overlay")
      .evaluate((e) => e.style.transform);
    await page.getByRole("button", { name: "Khóa dáng mẫu" }).click();
    await page
      .getByRole("button", { name: "Phóng to dáng mẫu" })
      .isDisabled()
      .then((value) => expect(value).toBeTruthy());
    await expect(page.getByTestId("pose-overlay")).toHaveAttribute(
      "style",
      /transform/,
    );
    expect(
      await page.getByTestId("pose-overlay").evaluate((e) => e.style.transform),
    ).toBe(before);
    await page.getByRole("button", { name: "Mở khóa dáng mẫu" }).click();
    await page.getByRole("button", { name: "Lật ngang dáng mẫu" }).click();
    await page.getByRole("button", { name: "Ẩn dáng mẫu" }).click();
    await expect(page.getByTestId("pose-overlay")).toHaveCSS("opacity", "0");
    await page.getByRole("button", { name: "Hiện dáng mẫu" }).click();

    const reference = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 32;
      c.height = 32;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#ff00fe";
      ctx.fillRect(0, 0, 32, 32);
      return c.toDataURL("image/png").split(",")[1];
    });
    await page.getByLabel("Tải ảnh mẫu").setInputFiles({
      name: "reference.png",
      mimeType: "image/png",
      buffer: Buffer.from(reference, "base64"),
    });
    await expect
      .poll(() =>
        page
          .getByTestId("pose-overlay")
          .locator("img")
          .evaluate((e) => (e as HTMLImageElement).src),
      )
      .toMatch(/^blob:/);
    await page.getByLabel("Độ mờ", { exact: false }).focus();
    await page.keyboard.press("End");
    await expect(page.getByTestId("pose-overlay")).toHaveCSS("opacity", "0.9");
    await page.getByLabel("Định dạng ảnh").selectOption("image/png");
    await page.getByLabel("Hẹn giờ").selectOption("3");
    await page.getByRole("button", { name: "Chụp ảnh" }).click();
    await expect(page.getByTestId("countdown")).toBeVisible();
    await page.getByRole("button", { name: "Hủy hẹn giờ" }).click();
    await expect(page.getByTestId("countdown")).toHaveCount(0);
    await page.getByRole("button", { name: "Chụp ảnh" }).click();
    await expect(page.getByTestId("countdown")).toBeVisible();
    const preview = page.getByTestId("clean-preview");
    await expect(preview).toBeVisible();
    const pixels = await preview.evaluate(async (el) => {
      const image = el as HTMLImageElement;
      await image.decode();
      const c = document.createElement("canvas");
      c.width = image.naturalWidth;
      c.height = image.naturalHeight;
      const x = c.getContext("2d")!;
      x.drawImage(image, 0, 0);
      const rgba = x.getImageData(0, 0, c.width, c.height).data;
      let magenta = 0;
      for (let i = 0; i < rgba.length; i += 4)
        if (rgba[i] === 255 && rgba[i + 1] === 0 && rgba[i + 2] === 254)
          magenta++;
      return { width: c.width, height: c.height, magenta };
    });
    const multiplier = Math.floor(Math.min(
      dimensions.width / 3, dimensions.height / 4, Math.sqrt(16_000_000 / 12),
    ));
    expect(pixels.width).toBe(3 * multiplier);
    expect(pixels.height).toBe(4 * multiplier);
    expect(pixels.magenta).toBe(0);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as Window & { fixtureTrack?: MediaStreamTrack })
              .fixtureTrack?.readyState,
        ),
      )
      .toBe("ended");
    // Both exits and retaking must confirm before discarding an unsaved frame.
    for (const control of [
      page.getByRole("link", { name: "Xem album chuyến đi" }),
      page.getByRole("link", { name: "Đóng camera" }),
      page.getByRole("button", { name: "Chụp lại" }),
    ]) {
      let warned = false;
      page.once("dialog", async (d) => {
        warned = true;
        await d.dismiss();
      });
      await control.click();
      expect(warned).toBe(true);
      await expect(page).toHaveURL(/\/pose$/);
      await expect(preview).toBeVisible();
    }
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Tải ảnh", exact: true }).click();
    expect((await download).suggestedFilename()).toMatch(/\.png$/);
    expect(uploads).toBe(0);
    // Simulate a slow network upload. The gallery shortcut must not bypass
    // the saving guard while the write is still in flight.
    const storagePattern = mockOrigin + "/storage/v1/object/vivu-trip-photos/**";
    let finishUpload!: () => void;
    const uploadGate = new Promise<void>((resolve) => { finishUpload = resolve; });
    await page.route(storagePattern, async (route) => {
      if (route.request().method() === "POST") await uploadGate;
      await route.continue();
    });
    try {
      await page.getByRole("button", { name: "Lưu album" }).click();
      await expect(page.getByRole("button", { name: "Đang lưu…" })).toBeDisabled();
      const shortcut = page.getByRole("link", { name: "Xem album chuyến đi" });
      await expect(shortcut).toHaveAttribute("aria-disabled", "true");
      // Invoke the actual click handler even though accessible state is disabled.
      await shortcut.click({ force: true });
      await expect(page).toHaveURL(/\/pose$/);
    } finally {
      finishUpload();
    }
    await expect(page.getByRole("button", { name: "Đã lưu" })).toBeDisabled();
    await page.unroute(storagePattern);
    expect(uploads).toBe(1);
    await page.getByRole("link", { name: "Xem album chuyến đi" }).click();
    await expect(page).toHaveURL(/\/album$/);
    await expect(
      page.getByRole("img", { name: "Ảnh trong album chuyến đi" }),
    ).toBeVisible();
    const openPhoto = page
      .getByRole("button", { name: "Xem ảnh", exact: true })
      .first();
    // A failed original download should finish loading and offer retry.
    await page.route(storagePattern, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ status: 404, contentType: "application/json", body: '{"error":"Fixture unavailable"}' })
        : route.continue(),
    );
    await openPhoto.click();
    const photoDialog = page.getByRole("dialog", { name: "Ảnh chuyến đi" });
    const closePhoto = photoDialog.getByRole("button", {
      name: "Đóng xem ảnh",
    });
    await expect(photoDialog.getByRole("alert")).toHaveText(/Không thể tải ảnh/);
    await expect(photoDialog.getByText("Đang tải ảnh gốc…")).toHaveCount(0);
    await expect(photoDialog.getByRole("button", { name: "Tải ảnh gốc" })).toBeDisabled();
    await page.unroute(storagePattern);
    await photoDialog.getByRole("button", { name: "Thử lại" }).click();
    await expect(
      photoDialog.getByRole("img", { name: "Ảnh gốc chuyến đi" }),
    ).toBeVisible();
    await expect(closePhoto).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(
      photoDialog.locator("button:not([disabled])").last(),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(closePhoto).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(photoDialog).toHaveCount(0);
    await expect(openPhoto).toBeFocused();
    // Reopening the tab with a cold cache exercises initial thumbnail
    // failure; a successful list refresh should reuse immutable thumbnails.
    await page.getByRole("link", { name: "Lịch trình", exact: true }).click();
    await page.route(storagePattern, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"Fixture unavailable"}' })
        : route.continue(),
    );
    await page.getByRole("link", { name: "Album", exact: true }).click();
    const retryThumbnail = page.getByRole("button", { name: "Thử tải lại ảnh thu nhỏ" });
    await expect(retryThumbnail).toBeVisible();
    await page.unroute(storagePattern);
    await retryThumbnail.click();
    await expect(retryThumbnail).toHaveCount(0);
    await expect(
      page.getByRole("img", { name: "Ảnh trong album chuyến đi" }),
    ).toBeVisible();
    // A single hung thumbnail must not stall the serial decode queue forever.
    // Save another clean frame, then deliberately hold the first listed GET.
    await page.getByRole("link", { name: "Mở camera Pose Overlay" }).click();
    await page.getByRole("button", { name: "Bật camera" }).click();
    await expect.poll(() =>
      page.locator("video").evaluate((v) => (v as HTMLVideoElement).videoWidth),
    ).toBeGreaterThan(0);
    await page.getByLabel("Hẹn giờ").selectOption("0");
    await page.getByRole("button", { name: "Chụp ảnh" }).click();
    await expect(page.getByTestId("clean-preview")).toBeVisible();
    await page.getByRole("button", { name: "Lưu album" }).click();
    await expect(page.getByRole("button", { name: "Đã lưu" })).toBeDisabled();
    expect(uploads).toBe(2);
    let releaseThumbnail: (() => void) | undefined;
    let thumbnailRequests = 0;
    await page.route(storagePattern, async (route) => {
      if (route.request().method() === "GET" && ++thumbnailRequests === 1) {
        await new Promise<void>((resolve) => { releaseThumbnail = resolve; });
        return route.abort().catch(() => {});
      }
      return route.continue();
    });
    try {
      await page.getByRole("link", { name: "Xem album chuyến đi" }).click();
      await expect(page.locator(".album-card")).toHaveCount(2);
      await expect(page.getByText("Tải ảnh quá lâu. Hãy thử lại.")).toBeVisible({ timeout: 35_000 });
      await expect(page.getByRole("img", { name: "Ảnh trong album chuyến đi" })).toHaveCount(1);
      expect(thumbnailRequests).toBe(2);
    } finally {
      releaseThumbnail?.();
      await page.unroute(storagePattern);
    }
    await page.getByRole("button", { name: "Làm mới album" }).click();
    await expect(page.getByRole("img", { name: "Ảnh trong album chuyến đi" })).toHaveCount(2);

    // Revalidate the list without downloading or decoding either previously
    // loaded original again, and retain the same visible image URLs.
    const thumbs = page.getByRole("img", { name: "Ảnh trong album chuyến đi" });
    const priorUrls = await thumbs.evaluateAll((images) => images.map((image) => (image as HTMLImageElement).src));
    let refreshGets = 0;
    await page.route(storagePattern, (route) => {
      if (route.request().method() === "GET") refreshGets++;
      return route.continue();
    });
    try {
      const refresh = page.getByRole("button", { name: "Làm mới album" });
      await refresh.click();
      await expect(refresh).toBeEnabled();
      await expect(thumbs).toHaveCount(2);
      expect(await thumbs.evaluateAll((images) => images.map((image) => (image as HTMLImageElement).src))).toEqual(priorUrls);
      expect(refreshGets).toBe(0);
    } finally {
      await page.unroute(storagePattern);
    }
    await page.getByRole("link", { name: "Lịch trình", exact: true }).click();

    // Navigating away must also release the serial queue immediately, even
    // when the cancelled SDK request does not settle until much later.
    let cancelledReadCount = 0;
    let releaseCancelledRead!: () => void;
    const cancelledReadGate = new Promise<void>((resolve) => { releaseCancelledRead = resolve; });
    const pageErrors: string[] = [];
    const recordPageError = (e: Error) => pageErrors.push(e.message);
    page.on("pageerror", recordPageError);
    await page.route(storagePattern, async (route) => {
      if (route.request().method() === "GET" && ++cancelledReadCount === 1) {
        await cancelledReadGate;
        return route.abort().catch(() => {});
      }
      return route.continue();
    });
    try {
      await page.getByRole("link", { name: "Album", exact: true }).click();
      await expect.poll(() => cancelledReadCount).toBeGreaterThanOrEqual(1);
      await page.getByRole("link", { name: "Lịch trình", exact: true }).click();
      await expect(page).toHaveURL(/\/itinerary$/);
      await expect(page.locator(".album-panel")).toHaveCount(0);
      await page.getByRole("link", { name: "Album", exact: true }).click();
      await expect(page.getByRole("img", { name: "Ảnh trong album chuyến đi" })).toHaveCount(2);
      expect(cancelledReadCount).toBeGreaterThanOrEqual(3);
      expect(pageErrors).toEqual([]);
    } finally {
      releaseCancelledRead();
      await page.unroute(storagePattern);
      page.off("pageerror", recordPageError);
    }
    // A second real browser session may read the private original while
    // active, but it cannot delete another member's photo or read it after
    // membership has been revoked (even using the previously valid URL).
    await page.goto(tripUrl + "/members");
    await page.getByRole("button", { name: "Mời bạn" }).click();
    const inviteDialog = page.getByRole("dialog");
    await inviteDialog.getByRole("button", { name: "Tạo link mời" }).click();
    const inviteInput = inviteDialog.locator("input[readonly]");
    await expect(inviteInput).toBeVisible();
    const invite = await inviteInput.inputValue();
    await inviteDialog.getByRole("button", { name: "Đóng" }).click();
    const other = await browser.newContext();
    try {
      await localOnly(other);
      const member = await other.newPage();
      await member.goto(invite);
      await member
        .getByLabel("Email", { exact: true })
        .fill("minh@example.invalid");
      await member.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
      await member.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
      await member
        .getByRole("button", { name: "Đăng nhập", exact: true })
        .click();
      await member.getByRole("button", { name: "Tham gia" }).click();
      await expect(member).toHaveURL(/\/itinerary$/);
      const original = member.waitForResponse(
        (response) =>
          response.url().startsWith(mockOrigin + "/storage/v1/object/") &&
          response.request().method() === "GET" &&
          response.ok(),
      );
      await member.getByRole("link", { name: "Album", exact: true }).click();
      await expect(
        member.getByRole("img", { name: "Ảnh trong album chuyến đi" }),
      ).toHaveCount(2);
      await expect(
        member.getByRole("button", { name: "Xóa ảnh", exact: true }),
      ).toHaveCount(0);
      const response = await original;
      const headers = await response.request().allHeaders();
      const directPhoto = response.url();
      expect(headers.authorization).toMatch(/^Bearer /);
      expect(headers.apikey).toBe("sb_publishable_e2e_fixture");
      await page.reload();
      await expect(page.getByText("Minh", { exact: true })).toBeVisible();
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Gỡ", exact: true }).click();
      await expect(page.getByText("Minh", { exact: true })).toHaveCount(0);
      const denied = await member.request.get(directPhoto, {
        headers: {
          authorization: headers.authorization,
          apikey: headers.apikey,
        },
      });
      expect(denied.status()).toBe(404);
      await member.reload();
      await expect(
        member.getByText(/không còn tồn tại hoặc bạn không có quyền/),
      ).toBeVisible();
    } finally {
      await other.close();
    }
    // Album deletion guard prevents orphan storage if trip is deleted first.
    await page.goto(tripUrl + "/members");
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Xóa chuyến đi" }).click();
    await expect(page.getByText(/Album còn ảnh/)).toBeVisible();
    await page.goto(tripUrl + "/album");
    const deletePhotos = page.getByRole("button", { name: "Xóa ảnh" });
    for (const remaining of [2, 1]) {
      await expect(deletePhotos).toHaveCount(remaining);
      page.once("dialog", (d) => d.accept());
      await deletePhotos.first().click();
      await expect(deletePhotos).toHaveCount(remaining - 1);
    }
    await expect(page.getByText("Chưa có ảnh")).toBeVisible();
  } finally {
    await context.close();
  }
});
