import { expect, test } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const before = process.env.VIVU_SPA_BASELINE === "1";

test("Home, sample, admin and feedback stay in one verified SPA workspace; logout never flashes the old sign-in card", async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await context.route("**/*", route =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort()
  );
  await page.goto("/trips");
  await page.getByLabel("Email", { exact: true }).fill("admin@example.invalid");
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  const account = page.getByRole("button", { name: "Tài khoản", exact: true });
  const sample = () => page.getByRole("link", { name: "Xem chuyến đi mẫu" });
  await expect(sample()).toBeVisible();
  await account.click();
  await expect(page.getByRole("link", { name: "Quản trị", exact: true })).toBeVisible();
  await account.click();

  let phase = "";
  const requests: { phase: string; path: string; type: string }[] = [];
  page.on("request", r => {
    if (!phase) return;
    const u = new URL(r.url());
    if (u.origin !== appOrigin) return;
    if (r.resourceType() === "document") requests.push({ phase, path: u.pathname, type: "document" });
    if (u.searchParams.has("_rsc") || r.headers().rsc === "1") requests.push({ phase, path: u.pathname, type: "rsc" });
    if (r.method() === "GET" && u.pathname.startsWith("/api/")) requests.push({ phase, path: u.pathname + u.search, type: "api" });
  });
  const home = async () => {
    await page.getByRole("link", { name: "Tất cả chuyến đi", exact: true }).click();
    await expect(sample()).toBeVisible();
  };
  const menu = async (label: string) => {
    await account.click();
    await page.getByRole("link", { name: label, exact: true }).click();
  };
  phase = "sample";
  await sample().click();
  await expect(page.getByText("Chuyến đi mẫu · Chỉ xem", { exact: true })).toBeVisible();
  await home();
  await sample().click();
  await expect(page.getByText("Chuyến đi mẫu · Chỉ xem", { exact: true })).toBeVisible();
  await home();

  phase = "feedback-first";
  await menu("Góp ý cho ViVu");
  await expect(page.getByRole("heading", { name: "Góp ý cho ViVu" })).toBeVisible();
  const title = page.getByLabel("Tiêu đề", { exact: false });
  await expect(title).toBeEnabled();
  await title.fill("Nội dung nháp cần được giữ lại");
  phase = "feedback-return";
  await home();
  await menu("Góp ý cho ViVu");
  await expect(title).toBeEnabled();
  const draftPreserved = await title.inputValue() === "Nội dung nháp cần được giữ lại";
  if (!before) expect(draftPreserved).toBe(true);
  await home();

  phase = "admin-first";
  await menu("Quản trị");
  await expect(page.getByRole("heading", { name: "Mức sử dụng tính năng" })).toBeVisible();
  await page.getByRole("link", { name: "Người dùng", exact: true }).click();
  const search = page.getByRole("textbox", { name: "Tìm kiếm" });
  await expect(search).toBeVisible();
  await search.fill("lan@example.invalid");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByText("lan@example.invalid", { exact: true })).toBeVisible();
  phase = "admin-return";
  await page.getByRole("link", { name: "Về ViVu" }).click();
  await expect(sample()).toBeVisible();
  await menu("Quản trị");
  await expect(page.getByRole("heading", { name: "Mức sử dụng tính năng" })).toBeVisible();
  await page.getByRole("link", { name: "Người dùng", exact: true }).click();
  await expect(search).toBeVisible();
  const searchPreserved = await search.inputValue() === "lan@example.invalid";
  if (!before) expect(searchPreserved).toBe(true);
  await page.getByRole("link", { name: "Về ViVu" }).click();
  await expect(sample()).toBeVisible();
  phase = "";
  console.log("WORKSPACE_SPA " + JSON.stringify({ requests, draftPreserved, searchPreserved }));
  if (!before) {
    expect(requests.filter(x => ["rsc", "document"].includes(x.type))).toEqual([]);
    expect(requests.filter(x => x.path === "/api/trips" || x.path === "/api/demo-trip")).toEqual([]);
    expect(requests.filter(x => x.phase === "feedback-return" && x.path.startsWith("/api/feedback"))).toEqual([]);
    expect(requests.filter(x => x.phase === "admin-return" && x.path.startsWith("/api/admin/") && !x.path.startsWith("/api/admin/session"))).toEqual([]);
  }
  let release: (() => void) | undefined;
  await page.route(mockOrigin + "/auth/v1/logout**", async route => {
    await new Promise<void>(r => { release = r; });
    await route.continue();
  });
  try {
    await account.click();
    await page.getByRole("button", { name: "Đăng xuất" }).click();
    await expect.poll(() => Boolean(release)).toBe(true);
    if (!before) {
      await expect(page.getByText("Đang đăng xuất an toàn…")).toBeVisible();
      await expect(account).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Đăng nhập", exact: true })).toHaveCount(0);
    }
  } finally { release?.(); }
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
});
