import { test, expect, type BrowserContext, type Page } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const key = "sb_publishable_e2e_fixture";
async function localOnly(context: BrowserContext) {
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
}
async function login(page: Page, email: string) {
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
}
async function token(context: BrowserContext, email: string) {
  const headers = { apikey: key };
  const sent = await context.request.post(mockOrigin + "/auth/v1/otp", {
    headers,
    data: { email },
  });
  expect(sent.ok()).toBe(true);
  const verified = await context.request.post(mockOrigin + "/auth/v1/verify", {
    headers,
    data: { email, token: "123456", type: "email" },
  });
  expect(verified.ok()).toBe(true);
  return (await verified.json()).access_token as string;
}
test("admin pages and RPCs require current role, manage metadata and preserve private trips", async ({
  page,
  browser,
  context,
}) => {
  test.setTimeout(240_000);
  await localOnly(context);
  const guest = await context.request.get(appOrigin + "/api/admin/session");
  expect(guest.status()).toBe(401);
  expect(guest.headers()["cache-control"]).toContain("no-store");
  const normal = await token(context, "lan@example.invalid");
  const normalHeaders = { Authorization: "Bearer " + normal };
  const adminToken = await token(context, "admin@example.invalid");
  const adminHeaders = { Authorization: "Bearer " + adminToken };

  expect(
    (
      await context.request.get(appOrigin + "/api/admin/session", {
        headers: normalHeaders,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await context.request.patch(appOrigin + "/api/admin/manage", {
        headers: normalHeaders,
        data: {
          op: "settings_update",
          payload: {
            feedbackEnabled: false,
            demoTripsEnabled: false,
            revision: 0,
          },
        },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await context.request.post(mockOrigin + "/rest/v1/rpc/vivu_admin", {
        headers: { ...normalHeaders, apikey: key },
        data: { op: "overview", payload: {} },
      })
    ).status(),
  ).toBe(403);
  const created = await context.request.post(appOrigin + "/api/trips", {
    headers: normalHeaders,
    data: {
      name: "Chuyến riêng kiểm tra Admin",
      place: "Đà Lạt",
      start: "2027-01-01",
      end: "2027-01-04",
      budget: 1000000,
    },
  });
  expect(created.status()).toBe(201);
  const trip = (await created.json()).data;
  expect(
    (
      await context.request.get(appOrigin + "/api/trips/" + trip.id, {
        headers: adminHeaders,
      })
    ).status(),
  ).toBe(404);

  await page.goto("/admin");
  await login(page, "lan@example.invalid");
  await expect(
    page.getByRole("heading", { name: "Không có quyền quản trị" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Quản trị ViVu", exact: true }),
  ).toHaveCount(0);

  const privileged = await browser.newContext({
    baseURL: appOrigin,
    viewport: { width: 375, height: 812 },
  });
  try {
    await localOnly(privileged);
    const p = await privileged.newPage();
    await p.goto("/admin");
    await login(p, "admin@example.invalid");
    await expect(
      p.getByRole("heading", { name: "Quản trị ViVu", exact: true }),
    ).toBeVisible();
    await expect(
      p.getByRole("heading", { name: "Mức sử dụng tính năng" }),
    ).toBeVisible();
    expect(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const roleNav = p.getByRole("navigation", { name: "Quản trị viên" });
    const recorded: string[] = [];
    p.on("request", (r) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith("/api/admin/") && u.pathname !== "/api/admin/session" && r.method() === "GET")
        recorded.push(u.pathname + u.search);
    });
    await p.getByRole("link", { name: "Người dùng", exact: true }).click();
    const search = p.getByRole("textbox", { name: "Tìm kiếm" });
    await search.fill("lan@example.invalid");
    await p.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    await expect(
      p.getByText("lan@example.invalid", { exact: true }),
    ).toBeVisible();
    await p.getByRole("button", { name: "Rà soát Lan" }).click();
    await p.getByLabel("Trạng thái rà soát").selectOption("follow_up");
    await p
      .getByLabel("Ghi chú nội bộ (không nhập thông tin nhạy cảm)")
      .fill("Kiểm tra hỗ trợ");
    await p.getByRole("button", { name: "Lưu rà soát" }).click();
    await expect(p.getByText("Đã lưu rà soát.")).toBeVisible();
    await expect(p.getByText("Ghi chú: Kiểm tra hỗ trợ")).toBeVisible();
    // A review mutates only its list; defer overview stats until revisited.
    expect(recorded.filter((url) => url.includes("op=overview"))).toHaveLength(
      0,
    );
    const refreshedStats = p.waitForResponse(
      (r) => r.ok() && new URL(r.url()).searchParams.get("op") === "overview",
    );
    await roleNav.getByRole("link", { name: "Tổng quan", exact: true }).click();
    await refreshedStats;
    await expect(
      p.getByRole("heading", { name: "Mức sử dụng tính năng" }),
    ).toBeVisible();
    const beforeReturn = recorded.length;
    await roleNav
      .getByRole("link", { name: "Người dùng", exact: true })
      .click();
    await expect(search).toHaveValue("lan@example.invalid");
    await expect(p.getByText("Ghi chú: Kiểm tra hỗ trợ")).toBeVisible();
    expect(recorded.length).toBe(beforeReturn);

    // An edit based on a stale revision must not let admins blindly repeat
    // the same request or overwrite a concurrent review.
    const conflictPath = "**/api/admin/manage";
    await p.route(conflictPath, async route => {
      if (route.request().method() !== "PATCH") return route.continue();
      await route.fulfill({ status: 409, json: { error: "Rà soát đã được cập nhật ở nơi khác." } });
    });
    await p.getByRole("button", { name: "Rà soát Lan" }).click();
    await p.getByLabel("Ghi chú nội bộ (không nhập thông tin nhạy cảm)").fill("Biểu mẫu stale");
    await p.getByRole("button", { name: "Lưu rà soát" }).click();
    await expect(p.getByText("Rà soát đã được cập nhật ở nơi khác.")).toBeVisible();
    await expect(p.getByRole("button", { name: "Lưu rà soát" })).toBeDisabled();
    await p.unroute(conflictPath);
    p.once("dialog", dialog => dialog.accept());
    await p.getByRole("button", { name: "Tải lại danh sách" }).click();
    await expect(p.getByText("Ghi chú: Kiểm tra hỗ trợ")).toBeVisible();
    await expect(p.getByRole("button", { name: "Lưu rà soát" })).toHaveCount(0);
    await p.getByRole("link", { name: "Chuyến đi", exact: true }).click();
    await p
      .getByRole("textbox", { name: "Tìm kiếm" })
      .fill("Chuyến riêng kiểm tra Admin");
    await p.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    await expect(
      p.getByRole("heading", { name: "Chuyến riêng kiểm tra Admin" }),
    ).toBeVisible();

    await p.getByRole("link", { name: "Cấu hình", exact: true }).click();
    const feedback = p.getByRole("checkbox", { name: /Nhận góp ý/ });
    const samples = p.getByRole("checkbox", { name: /chuyến đi mẫu/i });
    await expect(feedback).toBeChecked();
    await expect(samples).toBeChecked();
    await feedback.uncheck();
    await samples.uncheck();
    await p.getByRole("button", { name: "Lưu cấu hình" }).click();
    await expect(p.getByText("Đã lưu.", { exact: true })).toBeVisible();
    const flags = await context.request.post(
      mockOrigin + "/rest/v1/rpc/vivu_feature_enabled",
      {
        headers: { ...normalHeaders, apikey: key },
        data: { p_key: "demo_trips_enabled" },
      },
    );
    expect(await flags.json()).toBe(false);
    // Restore flags to keep the shared synthetic fixture clean for other tests.
    await feedback.check();
    await samples.check();
    await p.getByRole("button", { name: "Lưu cấu hình" }).click();
    await expect(p.getByText("Đã lưu.", { exact: true })).toBeVisible();
    await expect(
      p.getByRole("heading", { name: "Nhật ký quản trị gần đây" }),
    ).toHaveCount(0);
    expect(
      (
        await context.request.get(appOrigin + "/api/admin/manage?op=audit", {
          headers: adminHeaders,
        })
      ).status(),
    ).toBe(400);
    expect(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  } finally {
    await privileged.close();
  }
});
