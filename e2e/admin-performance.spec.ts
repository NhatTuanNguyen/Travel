import { test, expect, type Page } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

test("measure admin navigation and verify persistent workspace", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const calls: { kind: string; path: string }[] = [];
  let recording = false;
  await context.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (![appOrigin, mockOrigin].includes(url.origin)) return route.abort();
    const get = request.method() === "GET";
    const kind =
      url.origin === appOrigin && get && url.pathname.startsWith("/api/admin/")
        ? "api"
        : url.origin === appOrigin && (url.searchParams.has("_rsc") || request.headers()["rsc"] === "1")
          ? "rsc"
          : request.resourceType() === "document" && url.origin === appOrigin
            ? "document"
            : "";
    if (recording && kind) {
      calls.push({ kind, path: url.pathname + url.search });
      // Fixed network delay isolates the cost of unnecessary round-trips.
      if (kind !== "document")
        await new Promise((resolve) => setTimeout(resolve, 180));
    }
    return route.continue();
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/admin");
  await page.getByLabel("Email", { exact: true }).fill("admin@example.invalid");
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Mức sử dụng tính năng" }),
  ).toBeVisible();
  const spa = (await page.locator("[data-admin-shell]").count()) === 1;
  const nav = page.getByRole("navigation", { name: "Quản trị viên" });
  const menu = async (label: string) => {
    const link = nav.getByRole("link", { name: label, exact: true });
    if (await link.count()) await link.click();
    else await page.getByRole("button", { name: label, exact: true }).click();
  };
  const ready = {
    "Tổng quan": (p: Page) =>
      p.getByRole("heading", { name: "Mức sử dụng tính năng" }),
    "Người dùng": (p: Page) =>
      p.getByText("lan@example.invalid", { exact: true }),
    "Chuyến đi": (p: Page) =>
      p.getByRole("button", { name: "Tìm kiếm", exact: true }),
    "Chuyến đi mẫu": (p: Page) => p.getByLabel("Tên chuyến mẫu"),
    "Góp ý": (p: Page) => p.getByRole("heading", { name: /^\d+ góp ý$/ }),
    "Cấu hình": (p: Page) => p.getByRole("checkbox", { name: /Nhận góp ý/ }),
  } as const;
  const times: {
    section: string;
    ms: number;
    api: number;
    rsc: number;
    document: number;
  }[] = [];
  recording = true;
  await page.evaluate(() => {
    document.documentElement.dataset.benchmark = "persistent";
  });
  for (const section of [
    "Người dùng",
    "Tổng quan",
    "Chuyến đi mẫu",
    "Góp ý",
    "Chuyến đi mẫu",
    "Tổng quan",
    "Cấu hình",
    "Tổng quan",
  ] as const) {
    const start = Date.now(),
      from = calls.length;
    // The old dashboard exposes overview/users/settings as local tabs.
    if (
      !spa &&
      (section === "Tổng quan" || section === "Cấu hình") &&
      new URL(page.url()).pathname === "/admin"
    ) {
      await page.getByRole("button", { name: section, exact: true }).click();
    } else await menu(section);
    await expect(ready[section](page)).toBeVisible();
    if (section === "Cấu hình" && !spa)
      await expect(
        page.getByRole("heading", { name: "Nhật ký quản trị gần đây" }),
      ).toBeVisible();
    const step = calls.slice(from);
    times.push({
      section,
      ms: Date.now() - start,
      api: step.filter((c) => c.kind === "api").length,
      rsc: step.filter((c) => c.kind === "rsc").length,
      document: step.filter((c) => c.kind === "document").length,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (spa)
      await expect(
        nav.getByRole("link", { name: section, exact: true }),
      ).toHaveAttribute("aria-current", "page");
  }
  recording = false;
  console.log(
    "ADMIN_BENCH " +
      JSON.stringify({
        spa,
        times,
        totalApi: calls.filter((c) => c.kind === "api").length,
        totalRsc: calls.filter((c) => c.kind === "rsc").length,
        totalDocument: calls.filter((c) => c.kind === "document").length,
        totalMs: times.reduce((sum, t) => sum + t.ms, 0),
      }),
  );
  if (!spa) return;
  // Only unique cold panels fetch, with no server route navigation or audit.
  const adminData = calls.filter(
    (c) => c.kind === "api" && !c.path.includes("/session"),
  );
  expect(adminData).toHaveLength(4);
  expect(
    calls.filter((c) => c.kind === "rsc" || c.kind === "document"),
  ).toHaveLength(0);
  expect(
    await page.evaluate(() => document.documentElement.dataset.benchmark),
  ).toBe("persistent");
  expect(calls.some((c) => c.path.includes("op=audit"))).toBe(false);
  // Preserve unsaved editor state and Go Back/Forward.
  await menu("Chuyến đi mẫu");
  const name = page.getByLabel("Tên chuyến mẫu");
  const original = await name.inputValue();
  await name.fill("Bản nháp chưa lưu");
  await menu("Góp ý");
  const search = page.getByRole("searchbox", { name: "Tìm kiếm", exact: true });
  await search.fill("Từ khóa thử");
  await page.goBack();
  await expect(name).toHaveValue("Bản nháp chưa lưu");
  await page.goForward();
  await expect(search).toHaveValue("Từ khóa thử");
  await menu("Chuyến đi mẫu");
  await name.fill(original);
  await menu("Tổng quan");
  await page.screenshot({ path: "test-results/admin-overview-375.png" });
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.screenshot({ path: "test-results/admin-overview-1280.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 320, height: 750 });
  await menu("Cấu hình");
  await expect(ready["Cấu hình"](page)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "test-results/admin-settings-320.png" });
});
