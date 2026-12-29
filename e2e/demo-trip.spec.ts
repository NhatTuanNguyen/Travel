import { test, expect, type Page } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
async function signIn(page: Page, email: string, path: string) {
  await page.goto(path);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
}
test("Demo preview, atomic private copy, admin editing and enable/disable", async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 375, height: 839 });
  await page
    .context()
    .route("**/*", (route) =>
      [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
        ? route.continue()
        : route.abort(),
    );
  expect((await request.get(appOrigin + "/api/demo-trip")).status()).toBe(401);
  const sourceResponse = page.waitForResponse(
    (r) =>
      r.request().method() === "GET" &&
      new URL(r.url()).pathname === "/api/demo-trip" &&
      r.ok(),
  );
  await signIn(page, "lan@example.invalid", "/trips");
  const source = await sourceResponse;
  const body = await source.json();
  const ownerHeaders = {
    authorization: (await source.request().allHeaders()).authorization,
  };
  expect(
    (
      await request.get(appOrigin + "/api/admin/demo-trips", {
        headers: ownerHeaders,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.patch(appOrigin + "/api/admin/demo-trips", {
        headers: ownerHeaders,
        data: body.data,
      })
    ).status(),
  ).toBe(403);
  const card = page.getByRole("region", { name: "Chuyến đi mẫu" });
  await expect(card).toBeVisible();
  await expect(card.getByText("6 thành viên", { exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/demo-trip-mobile.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const demoEntryListReads: string[] = [];
  const observeDemoEntry = (r: import("@playwright/test").Request) => {
    if (r.method() === "GET" && new URL(r.url()).pathname === "/api/trips")
      demoEntryListReads.push(r.url());
  };
  page.on("request", observeDemoEntry);
  await card.getByRole("link", { name: "Xem chuyến đi mẫu" }).click();
  await expect(page).toHaveURL(/\/demo-trip\/dalat\/itinerary$/);
  await expect(
    page.getByText("Chuyến đi mẫu · Chỉ xem", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Khởi hành từ TP.HCM/).first()).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Thêm hoạt động", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Sửa", exact: true }),
  ).toHaveCount(0);
  const nav = page.getByRole("navigation", { name: "Điều hướng chuyến đi" });
  const navigate = async (name: string, tab: string) => {
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp("/demo-trip/dalat/" + tab + "$"));
    await expect(
      page.getByRole("heading", { name, exact: true, level: 1 }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  };
  const observed: string[] = [];
  const observe = (r: import("@playwright/test").Request) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/")) observed.push(r.method() + " " + path);
  };
  page.on("request", observe);
  await page.evaluate(() => {
    document.documentElement.dataset.demoNavigation = "same-page";
  });
  await page.getByRole("button", { name: /Ngày 4/ }).click();
  await expect(page.getByRole("button", { name: /Ngày 4/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.screenshot({ path: "test-results/demo-trip-preview-mobile.png" });
  await navigate("Hôm nay", "today");
  await expect(page.getByText(/Khởi hành từ TP.HCM/).first()).toBeVisible();
  await navigate("Chi phí", "expenses");
  await expect(
    page.getByRole("heading", { name: "19.410.000 ₫", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Lịch sử thanh toán" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Đã chuyển", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Ghi khoản chi", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({ path: "test-results/demo-trip-expenses-mobile.png" });
  await navigate("Thành viên", "members");
  await expect(
    page.getByRole("heading", { name: "6 thành viên" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: /Gỡ|Rời chuyến đi|Xóa chuyến đi|Thêm thành viên|Mời bạn/,
    }),
  ).toHaveCount(0);
  await navigate("Album", "album");
  await expect(
    page.getByRole("heading", { name: "Album chuyến đi mẫu" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Mở camera Pose Overlay" }),
  ).toHaveCount(0);
  await navigate("Lịch trình", "itinerary");
  await expect(page.getByRole("button", { name: /Ngày 4/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("link", { name: "Chuẩn bị hành lý" }).click();
  await expect(page).toHaveURL(/\/checklist$/);
  await expect(
    page.getByRole("heading", { name: "Checklist hành lý" }),
  ).toBeVisible();
  await expect(page.getByRole("checkbox").first()).toBeDisabled();
  await nav.getByRole("link", { name: "Lịch trình", exact: true }).click();
  await page.getByRole("link", { name: "Tổng hợp & xuất" }).click();
  await expect(page).toHaveURL(/\/summary$/);
  await expect(page.getByText("ViVu · Lịch trình minh họa")).toBeVisible();
  await page.getByRole("link", { name: "Quay lại lịch trình" }).click();
  expect(
    await page.evaluate(() => document.documentElement.dataset.demoNavigation),
  ).toBe("same-page");
  expect(observed.filter((value) => value.includes("/api/demo-trip"))).toEqual(
    [],
  );
  expect(
    observed.filter((value) =>
      /^(POST|PATCH|DELETE|PUT) |demo-preview-dalat/.test(value),
    ),
  ).toEqual([]);
  page.off("request", observe);
  page.off("request", observeDemoEntry);
  expect(demoEntryListReads).toEqual([]);
  // Deep-link refresh should resolve a template independently of any real trip.
  await page.goto("/demo-trip/dalat/expenses");
  await expect(
    page.getByRole("heading", { name: "19.410.000 ₫", exact: true }),
  ).toBeVisible();
  await page.getByText("Sao chép thành chuyến riêng", { exact: true }).click();
  const copyForm = page.getByRole("region", { name: "Chuyến đi mẫu chỉ xem" });
  await copyForm.getByLabel("Ngày bắt đầu bản sao").fill("2027-02-18");
  const copyNavigationRSC: string[] = [];
  const observeCopyNavigation = (r: import("@playwright/test").Request) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/trips/") && url.searchParams.has("_rsc"))
      copyNavigationRSC.push(url.pathname);
  };
  page.on("request", observeCopyNavigation);
  const copyResponse = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/demo-trip" &&
      r.request().method() === "POST",
  );
  await copyForm
    .getByRole("button", { name: "Sao chép chuyến đi mẫu", exact: true })
    .click();
  const copied = await copyResponse;
  expect(copied.status()).toBe(201);
  const { data: tripId } = await copied.json();
  await expect(page).toHaveURL(new RegExp("/trips/" + tripId + "/itinerary$"));
  await expect(page.getByText(/Khởi hành từ TP.HCM/).first()).toBeVisible();
  page.off("request", observeCopyNavigation);
  expect(copyNavigationRSC).toEqual([]);
  const api = appOrigin + "/api/trips/" + tripId;
  const snapshot = await (
    await request.get(api, { headers: ownerHeaders })
  ).json();
  expect(snapshot.data.members).toHaveLength(6);
  expect(snapshot.data.events).toHaveLength(19);
  expect(snapshot.data.expenses).toHaveLength(19);
  expect(snapshot.data.payments).toHaveLength(2);
  // Repeat exactly the same request after the server committed; no new copy.
  const retry = await request.post(appOrigin + "/api/demo-trip", {
    headers: ownerHeaders,
    data: copied.request().postDataJSON(),
  });
  expect(retry.status()).toBe(201);
  expect((await retry.json()).data).toBe(tripId);

  const settings = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await settings.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  const admin = await settings.newPage();
  let original: Record<string, unknown> | undefined,
    adminHeaders: { authorization: string } | undefined;
  try {
    const load = admin.waitForResponse(
      (r) =>
        r.request().method() === "GET" &&
        new URL(r.url()).pathname === "/api/admin/demo-trips" &&
        r.ok(),
    );
    await signIn(admin, "admin@example.invalid", "/admin/demo-trips");
    const loaded = await load;
    original = (await loaded.json()).data;
    adminHeaders = {
      authorization: (await loaded.request().allHeaders()).authorization,
    };
    await expect(
      admin.getByRole("heading", { name: "Chuyến đi mẫu", exact: true }),
    ).toBeVisible();
    await admin.screenshot({ path: "test-results/demo-trip-admin-mobile.png" });
    expect(
      await admin.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await admin.getByLabel("Tên chuyến mẫu").fill("Mẫu Đà Lạt đã cập nhật");
    await admin.getByLabel("Hiển thị mẫu cho người dùng").uncheck();
    await admin.getByRole("button", { name: "Lưu chuyến đi mẫu" }).click();
    await expect(admin.getByText(/Đã lưu chuyến đi mẫu/)).toBeVisible();
    expect(
      (
        await (
          await request.get(appOrigin + "/api/demo-trip", {
            headers: ownerHeaders,
          })
        ).json()
      ).data,
    ).toBeNull();
    await page.goto("/demo-trip/dalat/expenses");
    await expect(
      page.getByRole("heading", { name: "Chuyến đi mẫu hiện chưa khả dụng" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Chi phí", exact: true }),
    ).toHaveCount(0);
    const old = await request.get(api, { headers: ownerHeaders });
    expect((await old.json()).data.name).toBe(snapshot.data.name);
    // Old successful clone request still resolves when hidden.
    expect(
      (
        await (
          await request.post(appOrigin + "/api/demo-trip", {
            headers: ownerHeaders,
            data: copied.request().postDataJSON(),
          })
        ).json()
      ).data,
    ).toBe(tripId);
    const disabled = await request.post(appOrigin + "/api/demo-trip", {
      headers: ownerHeaders,
      data: {
        ...copied.request().postDataJSON(),
        requestId: crypto.randomUUID(),
      },
    });
    expect(disabled.status()).toBe(404);
    await admin.getByLabel("Hiển thị mẫu cho người dùng").check();
    await admin.getByRole("button", { name: "Lưu chuyến đi mẫu" }).click();
    await expect(admin.getByText(/Đã lưu chuyến đi mẫu/)).toBeVisible();
    const updated = (
      await (
        await request.get(appOrigin + "/api/demo-trip", {
          headers: ownerHeaders,
        })
      ).json()
    ).data;
    expect(updated.template.name).toBe("Mẫu Đà Lạt đã cập nhật");
    await page.goto("/trips");
    await expect(
      page
        .getByRole("region", { name: "Chuyến đi mẫu" })
        .getByText("Mẫu Đà Lạt đã cập nhật", { exact: true }),
    ).toBeVisible();
  } finally {
    if (original && adminHeaders) {
      const current = (
        await (
          await request.get(appOrigin + "/api/admin/demo-trips", {
            headers: adminHeaders,
          })
        ).json()
      ).data;
      if (current)
        await request.patch(appOrigin + "/api/admin/demo-trips", {
          headers: adminHeaders,
          data: {
            enabled: original.enabled,
            template: original.template,
            version: current.version,
          },
        });
    }
    await settings.close();
  }
});
