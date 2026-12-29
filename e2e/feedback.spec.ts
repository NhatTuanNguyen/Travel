import { test, expect, type BrowserContext, type Page, type APIRequestContext } from "@playwright/test";
const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const fixtureHeaders = { apikey: "sb_publishable_e2e_fixture" };
const localOnly = (context: BrowserContext) => context.route("**/*", route =>
  [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
async function login(page: Page, path: string, email: string) {
  await page.goto(path);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Gửi mã đăng nhập", exact: true }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(path + "$"));
}
async function bearer(request: APIRequestContext, email: string) {
  const otp = await request.post(mockOrigin + "/auth/v1/otp", {
    headers: fixtureHeaders, data: { email },
  });
  expect(otp.ok()).toBeTruthy();
  const auth = await request.post(mockOrigin + "/auth/v1/verify", {
    headers: fixtureHeaders, data: { email, token: "123456", type: "email" },
  });
  expect(auth.ok()).toBeTruthy();
  return { ...fixtureHeaders, Authorization: "Bearer " + (await auth.json()).access_token };
}
test("feedback user history is private and admins search/filter/update all statuses", async ({ page, context, browser, request }) => {
  test.setTimeout(180_000);
  context.setDefaultTimeout(20_000);
  await localOnly(context);
  await page.setViewportSize({ width: 375, height: 812 });
  const anonymous = await request.get(appOrigin + "/api/feedback");
  expect(anonymous.status()).toBe(401);
  expect((await request.get(appOrigin + "/api/admin/feedback")).status()).toBe(401);

  await login(page, "/feedback", "lan@example.invalid");
  await expect(page.getByRole("heading", { name: "Góp ý cho ViVu" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Gửi góp ý", exact: true })).toBeEnabled();
  await expect(page.getByRole("radio")).toHaveCount(3);
  await page.getByRole("radio", { name: "Báo lỗi" }).check();
  const title = "Kiểm thử bản đồ " + crypto.randomUUID().slice(0, 8);
  await page.getByRole("textbox", { name: "Tiêu đề", exact: true }).fill(title);
  await page.getByRole("textbox", { name: "Nội dung góp ý", exact: true }).fill("Bản đồ không hiện ở địa điểm. Cần thông báo rõ hơn.");
  await page.getByRole("button", { name: "Gửi góp ý", exact: true }).click();
  await expect(page.getByText(/Cảm ơn bạn!/)).toBeVisible();
  const own = page.getByRole("article").filter({ hasText: title });
  await expect(own.getByText("Mới", { exact: true })).toBeVisible();
  await expect(own.getByText(/ID người gửi/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  const ordinary = await bearer(request, "lan@example.invalid");
  const userResponse = await request.get(appOrigin + "/api/feedback", { headers: ordinary });
  expect(userResponse.ok()).toBeTruthy();
  const report = (await userResponse.json()).data.items.find((row: { title: string }) => row.title === title);
  expect(report).toBeTruthy();
  const denied = await request.get(appOrigin + "/api/admin/feedback", { headers: ordinary });
  expect(denied.status()).toBe(403);
  const denyUpdate = await request.patch(appOrigin + "/api/admin/feedback", {
    headers: ordinary, data: { id: report.id, status: "completed", expectedStatus: "new" },
  });
  expect(denyUpdate.status()).toBe(403);
  const direct = await request.post(mockOrigin + "/rest/v1/rpc/feedback", {
    headers: ordinary, data: { op: "admin_list", payload: {} },
  });
  expect(direct.status()).toBe(403);
  const stranger = await bearer(request, "an@example.invalid");
  const strangerHistory = await request.get(appOrigin + "/api/feedback", { headers: stranger });
  expect(strangerHistory.ok()).toBeTruthy();
  expect((await strangerHistory.json()).data.items.some((row: { id: string }) => row.id === report.id)).toBe(false);

  const adminContext = await browser.newContext({ baseURL: appOrigin, viewport: { width: 390, height: 844 } });
  try {
    adminContext.setDefaultTimeout(20_000);
    await localOnly(adminContext);
    const admin = await adminContext.newPage();
    await login(admin, "/admin/feedback", "admin@example.invalid");
    await expect(admin.getByRole("heading", { name: "Quản lý góp ý" })).toBeVisible();
    await admin.getByRole("searchbox", { name: "Tìm kiếm", exact: true }).fill(title);
    await admin.getByRole("combobox", { name: "Loại góp ý", exact: true }).selectOption("bug");
    await admin.getByRole("button", { name: "Lọc & tìm" }).click();
    const card = admin.getByRole("article").filter({ hasText: title });
    await expect(card).toBeVisible();
    await expect(card.getByText(/ID người gửi/)).toBeVisible();
    for (const [value, label] of [
      ["reviewing", "Đang xem xét"], ["in_progress", "Đang xử lý"], ["completed", "Đã hoàn thành"],
    ]) {
      await card.getByRole("combobox", { name: "Cập nhật trạng thái" }).selectOption(value);
      await card.getByRole("button", { name: "Lưu trạng thái" }).click();
      await expect(card.locator('[data-status="' + value + '"]')).toHaveText(label);
    }
    await admin.getByRole("combobox", { name: "Trạng thái", exact: true }).selectOption("new");
    await admin.getByRole("button", { name: "Lọc & tìm" }).click();
    await expect(admin.getByText("Không tìm thấy góp ý phù hợp.")).toBeVisible();
    expect(await admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  } finally {
    await adminContext.close();
  }
  await page.getByRole("button", { name: "Tải lại", exact: true }).click();
  await expect(own.getByText("Đã hoàn thành", { exact: true })).toBeVisible();

  // Simulate a slow second page with a fixture response. The paginator must
  // never label responses from the previous page as the new page.
  let finishPage: (() => void) | undefined;
  const delayedPage = new Promise<void>(resolve => { finishPage = resolve; });
  const paginationPath = "**/api/feedback?*";
  await page.route(paginationPath, async route => {
    const params = new URL(route.request().url()).searchParams;
    const second = params.get("offset") === "20";
    if (second) await delayedPage;
    const item = second ? { ...report, title: "Góp ý trang thứ hai" } : report;
    await route.fulfill({ json: { data: { enabled: true, total: 21, items: [item] } } });
  });
  await page.getByRole("button", { name: "Tải lại", exact: true }).click();
  await expect(page.getByRole("button", { name: "Trang sau" })).toBeEnabled();
  await page.getByRole("button", { name: "Trang sau" }).click();
  try {
    await expect(page.getByText("Trang 2", { exact: true })).toBeVisible();
    await expect(page.getByText("Đang tải góp ý…")).toBeVisible();
    await expect(own).toHaveCount(0);
  } finally {
    finishPage?.();
  }
  await expect(page.getByText("Góp ý trang thứ hai", { exact: true })).toBeVisible();
  await page.unroute(paginationPath);
  await page.getByRole("button", { name: "Trang trước" }).click();
  await expect(own).toBeVisible();

  // A second tab signing out must clear private feedback already displayed in
  // the first tab, not merely block its next API request.
  const secondTab = await context.newPage();
  try {
    await secondTab.goto("/trips");
    await secondTab.getByRole("button", { name: "Tài khoản", exact: true }).click();
    await secondTab.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    await expect(secondTab).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/\/login\?next=%2Ffeedback/);
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  } finally {
    await secondTab.close();
  }
});
