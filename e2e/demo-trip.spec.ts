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
  await card
    .getByText("Xem lịch trình và chi phí mẫu", { exact: true })
    .click();
  await expect(
    card.getByText("Khởi hành từ TP.HCM", { exact: false }),
  ).toBeVisible();
  await expect(
    card.getByRole("heading", { name: "Thanh toán minh họa" }),
  ).toBeVisible();
  await card
    .getByText("Xem lịch trình và chi phí mẫu", { exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/demo-trip-preview-mobile.png" });
  await card.getByLabel("Ngày bắt đầu bản sao").fill("2027-02-18");
  const copyResponse = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/demo-trip" &&
      r.request().method() === "POST",
  );
  await card
    .getByRole("button", { name: "Sao chép chuyến đi mẫu", exact: true })
    .click();
  const copied = await copyResponse;
  expect(copied.status()).toBe(201);
  const { data: tripId } = await copied.json();
  await expect(page).toHaveURL(new RegExp("/trips/" + tripId + "/itinerary$"));
  await expect(page.getByText(/Khởi hành từ TP.HCM/).first()).toBeVisible();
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
