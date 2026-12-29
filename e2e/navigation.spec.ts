import { test, expect, type Page } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

async function assertMobileLayout(page: Page) {
  const metrics = await page.evaluate(() => {
    const box = (selector: string) =>
      document.querySelector(selector)!.getBoundingClientRect();
    const logo = box(".logo"),
      trigger = box(".account-trigger");
    const nav = document.querySelector(".main-nav")?.getBoundingClientRect();
    const anchors = [...document.querySelectorAll(".main-nav a")];
    return {
      viewport: innerWidth,
      width: document.documentElement.scrollWidth,
      headerFits:
        logo.right <= trigger.left &&
        trigger.right <= innerWidth &&
        trigger.height >= 44,
      navRight: nav?.right ?? 0,
      labelsFit: anchors.every((a) => {
        const r = a.getBoundingClientRect(),
          label = a.querySelector("span")!.getBoundingClientRect();
        return label.left >= r.left - 1 && label.right <= r.right + 1;
      }),
      linksFit: anchors.every((a) => {
        const r = a.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth + 1 && r.height >= 44;
      }),
    };
  });
  expect(metrics.width).toBeLessThanOrEqual(metrics.viewport + 1);
  expect(metrics.headerFits).toBeTruthy();
  expect(metrics.navRight).toBeLessThanOrEqual(metrics.viewport + 1);
  expect(metrics.linksFit).toBeTruthy();
  expect(metrics.labelsFit).toBeTruthy();
}

test("mobile account header and instant trip tabs keep cached data on a slow network", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 839 });
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  await page.goto("/trips");
  // This test renames the profile. Its fixture account must not be shared
  // with camera/album tests that create trips and preserve member history.
  await page.getByLabel("Email", { exact: true }).fill("navigation@example.invalid");
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.getByRole("button", { name: "Tài khoản", exact: true }).click();
  await page.getByRole("link", { name: "Hồ sơ", exact: true }).click();
  await page.getByLabel("Tên hiển thị").fill("Nhật Tuấn Nguyễn");
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.locator(".account-trigger-name b")).toHaveText(
    "Nhật Tuấn Nguyễn",
  );
  await page.getByRole("link", { name: "Tất cả chuyến đi" }).click();
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Tên chuyến đi" })
    .fill("Đà Lạt navigation");
  await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  const createNavigationRSC: string[] = [];
  const observeCreateNavigation = (r: import("@playwright/test").Request) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/trips/") && url.searchParams.has("_rsc"))
      createNavigationRSC.push(url.pathname);
  };
  page.on("request", observeCreateNavigation);
  const created = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/trips" && response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  const createdResponse = await created;
  expect(createdResponse.status()).toBe(201);
  const createdTrip = (await createdResponse.json()).data;
  expect(createdTrip.members).toContainEqual({ id: createdTrip.owner, name: "Nhật Tuấn Nguyễn" });
  await expect(page).toHaveURL(/\/itinerary$/);
  await expect(
    page.getByRole("heading", { name: "Lịch trình", exact: true }),
  ).toBeVisible();
  page.off("request", observeCreateNavigation);
  expect(createNavigationRSC).toEqual([]);
  const tripUrl = page.url().replace(/\/itinerary$/, "");
  await page
    .getByRole("link", { name: "Tất cả chuyến đi", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /Xin chào, Nhật Tuấn Nguyễn/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Điều hướng chuyến đi" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Cài đặt", exact: true }),
  ).toHaveCount(0);
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 839 });
    await assertMobileLayout(page);
  }
  await page.setViewportSize({ width: 375, height: 839 });
  await page.screenshot({
    path: "test-results/mobile-dashboard-fixed.png",
    fullPage: false,
  });
  // Hold the background data request. Known trip content should render
  // without waiting for a second auth/list round trip.
  let release!: () => void;
  let hits = 0;
  let listHits = 0;
  let authHits = 0;
  let rscHits = 0;
  const held: Promise<void>[] = [];
  await page.evaluate(() => {
    (
      window as Window & { vivuNavigationMarker?: boolean }
    ).vivuNavigationMarker = true;
  });
  page.on("request", (r) => {
    if (r.method() === "GET" && new URL(r.url()).pathname === "/api/trips")
      listHits++;
    if (new URL(r.url()).pathname === "/auth/v1/user") authHits++;
    if (new URL(r.url()).searchParams.has("_rsc")) rscHits++;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const snapshotPattern = "**/api/trips/**";
  await page.route(snapshotPattern, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    hits++;
    const request = gate.then(async () => {
      try {
        await route.continue();
      } catch (error) {
        // Chromium may cancel an in-flight request during history traversal.
        if (
          !(error instanceof Error) ||
          !/already handled|closed|aborted/i.test(error.message)
        )
          throw error;
      }
    });
    held.push(request);
    await request;
  });
  try {
    // The featured trip is not guaranteed to be the one created above.
    // Choose the exact cached trip, regardless of other trips in the fixture.
    await page.locator(`main a[href="${new URL(tripUrl).pathname}/today"]`).click();
    await expect(page).toHaveURL(tripUrl + "/today");
    await expect(
      page.getByRole("heading", { name: "Hôm nay", exact: true }),
    ).toBeVisible();
    await expect.poll(() => hits).toBeGreaterThan(0);
    const before = hits,
      listsBefore = listHits,
      authBefore = authHits,
      rscBefore = rscHits;
    const contents: Record<string, string> = {
      "Thành viên": "Nhật Tuấn Nguyễn (bạn)",
      "Chi phí": "Chưa có khoản chi. Ghi khoản chi đầu tiên để bắt đầu.",
      "Hôm nay": "Chưa có hoạt động trong ngày.",
      Album: "Chưa có ảnh",
      "Lịch trình": "Chưa có hoạt động trong ngày.",
    };
    for (const name of [
      "Thành viên",
      "Chi phí",
      "Hôm nay",
      "Album",
      "Lịch trình",
    ]) {
      await page.getByRole("link", { name, exact: true }).click();
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
      await expect(page.getByText("Đang tải chuyến đi…")).toHaveCount(0);
      if (contents[name])
        await expect(
          page.getByText(contents[name], { exact: true }),
        ).toBeVisible();
      expect(
        await page.evaluate(
          () =>
            (window as Window & { vivuNavigationMarker?: boolean })
              .vivuNavigationMarker,
        ),
      ).toBe(true);
      await assertMobileLayout(page);
    }
    expect(hits).toBe(before);
    expect(listHits).toBe(listsBefore);
    expect(authHits).toBe(authBefore);
    expect(rscHits).toBe(rscBefore);
    await page.goBack();
    await expect(
      page.getByRole("heading", { name: "Album", exact: true }),
    ).toBeVisible();
    await page.goForward();
    await expect(
      page.getByRole("heading", { name: "Lịch trình", exact: true }),
    ).toBeVisible();
  } finally {
    release();
    await Promise.all(held);
    await page.unroute(snapshotPattern);
  }
  await page.getByRole("button", { name: "Tài khoản", exact: true }).click();
  await page.getByRole("link", { name: "Cài đặt", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Cài đặt tài khoản" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Tất cả chuyến đi", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Đà Lạt navigation",
      exact: true,
      level: 2,
    }),
  ).toBeVisible();
  await page.goto(tripUrl + "/members");
  await expect(
    page.getByRole("heading", { name: "Thành viên", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Nhật Tuấn Nguyễn (bạn)")).toBeVisible();
  await page.getByRole("button", { name: "Tài khoản", exact: true }).click();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText("Đà Lạt navigation")).toHaveCount(0);
});
