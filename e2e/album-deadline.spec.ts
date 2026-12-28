import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const bucket = "vivu-trip-photos";
const objectRoot = mockOrigin + "/storage/v1/object/" + bucket;
const listPath = mockOrigin + "/storage/v1/object/list/" + bucket;
const cors = { "access-control-allow-origin": appOrigin };

async function createTrip(context: BrowserContext, name: string) {
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  await context.grantPermissions(["camera"], { origin: appOrigin });
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(appOrigin + "/trips");
  await page.getByLabel("Email", { exact: true }).fill("an@example.invalid");
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Tên chuyến đi").fill(name);
  await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page).toHaveURL(/\/itinerary$/);
  await page.getByRole("link", { name: "Album", exact: true }).click();
  await expect(page.getByText("Chưa có ảnh")).toBeVisible();
  return page;
}

async function capture(page: Page) {
  await page.getByRole("link", { name: "Mở camera Pose Overlay" }).click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await expect.poll(() =>
    page.locator("video").evaluate((v) => (v as HTMLVideoElement).videoWidth),
  ).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Chụp ảnh" }).click();
  await expect(page.getByTestId("clean-preview")).toBeVisible();
}

async function openAlbum(page: Page) {
  await page.getByRole("link", { name: "Xem album chuyến đi" }).click();
  await expect(page).toHaveURL(/\/album$/);
}

test("uncertain upload checks the exact capture key, never blindly retries, and unlocks camera", async ({ context }) => {
  test.setTimeout(180_000);
  const page = await createTrip(context, "Album upload deadline test");
  await capture(page);
  const pose = page.locator(".pose-screen");

  const writes: string[] = [];
  const searchTerms: string[] = [];
  let firstCommitted = false;
  let failVerification = false;
  let releaseUpload!: () => void;
  const uploadGate = new Promise<void>((resolve) => { releaseUpload = resolve; });
  await page.route(listPath, (route) => {
    const search = route.request().postDataJSON()?.search;
    if (typeof search === "string") {
      searchTerms.push(search);
      if (failVerification)
        return route.fulfill({ status: 503, headers: cors, json: { message: "Verification unavailable" } });
    }
    return route.continue();
  });
  await page.route(objectRoot + "/**", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    writes.push(route.request().url());
    expect(route.request().headers()["x-upsert"]).toBe("false");
    if (writes.length === 1) {
      // The server has written the image, but the response never arrives.
      const committed = await route.fetch();
      expect(committed.ok()).toBe(true);
      firstCommitted = true;
      await uploadGate;
      return route.fulfill({ response: committed }).catch(() => {});
    }
    if (writes.length === 2) {
      // This failure occurs before the server sees the second capture.
      return route.fulfill({ status: 504, headers: cors, json: { message: "Fixture unavailable" } });
    }
    return route.continue();
  });

  try {
    await page.getByRole("button", { name: "Lưu album" }).click();
    await expect.poll(() => firstCommitted).toBe(true);
    await expect(page.getByRole("button", { name: "Đang lưu…" })).toBeDisabled();
    await expect(pose.getByRole("alert")).toContainText("Chưa xác nhận ảnh đã lưu.", { timeout: 65_000 });
    await expect(page.getByRole("button", { name: "Đã lưu", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tải ảnh", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Chụp lại" })).toBeEnabled();
    await expect(page.getByTestId("clean-preview")).toBeVisible();
    expect(writes).toHaveLength(1);
    failVerification = true;
    await page.getByRole("button", { name: "Kiểm tra đã lưu" }).click();
    await expect(pose.getByRole("alert")).toContainText("Không thể mở album.");
    await expect(page.getByRole("button", { name: "Kiểm tra đã lưu" })).toBeEnabled();
    expect(writes).toHaveLength(1);
    failVerification = false;
    await page.getByRole("button", { name: "Kiểm tra đã lưu" }).click();
    await expect(page.getByRole("button", { name: "Đã lưu", exact: true })).toBeDisabled();
    const name = new URL(writes[0]).pathname.split("/").at(-1);
    expect(searchTerms).toEqual([name, name]);
    expect(writes).toHaveLength(1);
  } finally {
    releaseUpload();
  }

  await openAlbum(page);
  await expect(page.locator(".album-card")).toHaveCount(1);

  await capture(page);
  await page.getByRole("button", { name: "Lưu album" }).click();
  await expect(pose.getByRole("alert")).toContainText("Chưa xác nhận ảnh đã lưu.");
  expect(writes).toHaveLength(2);
  await page.getByRole("button", { name: "Kiểm tra đã lưu" }).click();
  await expect(pose.getByRole("alert")).toContainText("Chưa thấy ảnh trong album.");
  expect(writes).toHaveLength(2);
  await page.getByRole("button", { name: "Lưu album" }).click();
  await expect(page.getByRole("button", { name: "Đã lưu", exact: true })).toBeDisabled();
  expect(writes).toHaveLength(3);
  expect(writes[2]).toBe(writes[1]);
  expect(writes[2]).not.toBe(writes[0]);
  await openAlbum(page);
  await expect(page.locator(".album-card")).toHaveCount(2);
});

test("album list deadline retains confirmed cards; uncertain delete requires successful refresh", async ({ context }) => {
  test.setTimeout(240_000);
  const page = await createTrip(context, "Album list and delete deadline test");
  await capture(page);
  await page.getByRole("button", { name: "Lưu album" }).click();
  await expect(page.getByRole("button", { name: "Đã lưu", exact: true })).toBeDisabled();

  let hangList = true;
  let denyList = false;
  let releaseList: (() => void) | undefined;
  await page.route(listPath, async (route) => {
    if (denyList)
      return route.fulfill({ status: 403, headers: cors, json: { code: "AccessDenied", message: "Fixture access revoked" } });
    if (!hangList) return route.continue();
    await new Promise<void>((resolve) => { releaseList = resolve; });
    return route.abort().catch(() => {});
  });
  const album = page.locator(".album-panel");
  const cards = page.locator(".album-card");
  const retry = album.getByRole("button", { name: "Thử lại" });
  try {
    await openAlbum(page);
    await expect(album.getByRole("alert")).toContainText("Tải album quá lâu.", { timeout: 20_000 });
    await expect(album.getByText("Chưa có ảnh")).toHaveCount(0);
    expect(releaseList).toBeDefined();
  } finally {
    hangList = false;
    releaseList?.();
  }
  await retry.click();
  await expect(cards).toHaveCount(1);

  await capture(page);
  await page.getByRole("button", { name: "Lưu album" }).click();
  await expect(page.getByRole("button", { name: "Đã lưu", exact: true })).toBeDisabled();
  await openAlbum(page);
  await expect(cards).toHaveCount(2);
  await expect(album.getByRole("img", { name: "Ảnh trong album chuyến đi" })).toHaveCount(2);

  hangList = true;
  try {
    await album.getByRole("button", { name: "Làm mới album" }).click();
    await expect(cards).toHaveCount(2);
    await expect(album.getByRole("alert")).toContainText("Ảnh đã tải trước đó vẫn được giữ lại.", { timeout: 20_000 });
    await expect(cards).toHaveCount(2);
    await expect(album.getByRole("img", { name: "Ảnh trong album chuyến đi" })).toHaveCount(2);
  } finally {
    hangList = false;
    releaseList?.();
  }
  await retry.click();
  await expect(album.getByRole("alert")).toHaveCount(0);
  const deletes = album.getByRole("button", { name: "Xóa ảnh" });
  await expect(deletes.first()).toBeEnabled();

  // A definite permission denial differs from a transient list outage.
  denyList = true;
  await album.getByRole("button", { name: "Làm mới album" }).click();
  await expect(album.getByRole("alert")).toContainText("Bạn không còn quyền truy cập album");
  await expect(cards).toHaveCount(0);
  await expect(album.getByRole("img", { name: "Ảnh trong album chuyến đi" })).toHaveCount(0);
  await expect(album.getByText("Chưa có ảnh")).toHaveCount(0);
  await expect(album.getByText("Ảnh đã tải trước đó vẫn được giữ lại.")).toHaveCount(0);
  denyList = false;
  await retry.click();
  await expect(cards).toHaveCount(2);
  await expect(deletes.first()).toBeEnabled();

  let committedDelete = false;
  let releaseDelete!: () => void;
  const deleteGate = new Promise<void>((resolve) => { releaseDelete = resolve; });
  const deleteRequests: string[][] = [];
  await page.route(objectRoot, async (route) => {
    if (route.request().method() !== "DELETE") return route.continue();
    deleteRequests.push(route.request().postDataJSON().prefixes);
    if (deleteRequests.length === 1) {
      const committed = await route.fetch();
      expect(committed.ok()).toBe(true);
      committedDelete = true;
      await deleteGate;
      return route.fulfill({ response: committed }).catch(() => {});
    }
    if (deleteRequests.length === 2)
      return route.fulfill({ headers: cors, json: [] });
    return route.continue();
  });

  try {
    page.once("dialog", (dialog) => dialog.accept());
    await deletes.first().click();
    await expect.poll(() => committedDelete).toBe(true);
    await expect(album.getByRole("alert")).toContainText("Chưa xác nhận ảnh đã xóa.", { timeout: 20_000 });
    await expect(cards).toHaveCount(2);
    await expect(deletes.first()).toBeDisabled();
    await expect(deletes.last()).toBeDisabled();
    expect(deleteRequests).toHaveLength(1);
    await retry.click();
    await expect(cards).toHaveCount(1);
    await expect(deletes.first()).toBeEnabled();
    expect(deleteRequests).toHaveLength(1);
  } finally {
    releaseDelete();
  }

  // A successful HTTP response with no matching deletion is not confirmation.
  page.once("dialog", (dialog) => dialog.accept());
  await deletes.first().click();
  await expect(album.getByRole("alert")).toContainText("Chưa xác nhận ảnh đã xóa.");
  await expect(cards).toHaveCount(1);
  await expect(deletes.first()).toBeDisabled();
  expect(deleteRequests).toHaveLength(2);
  await retry.click();
  await expect(deletes.first()).toBeEnabled();
  await expect(cards).toHaveCount(1);
  expect(deleteRequests).toHaveLength(2);
  // A new explicit delete action may now target the still-visible exact key.
  page.once("dialog", (dialog) => dialog.accept());
  await deletes.first().click();
  await expect(album.getByText("Chưa có ảnh")).toBeVisible();
  expect(deleteRequests).toHaveLength(3);
  expect(deleteRequests[2]).toEqual(deleteRequests[1]);
  expect(deleteRequests[2]).not.toEqual(deleteRequests[0]);
});
