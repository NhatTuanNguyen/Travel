import { test, expect } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const dateOffset = (days: number) =>
  new Date(Date.now() + days * 86400000 + 7 * 3600000)
    .toISOString()
    .slice(0, 10);

test("Today defaults to today and title edits preserve historical split and category", async ({
  page,
  context,
  request,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 375, height: 839 });
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  await page.goto("/trips");
  await page.getByLabel("Email", { exact: true }).fill("lan@example.invalid");
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();

  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const tripForm = page.getByRole("dialog");
  await tripForm
    .getByLabel("Tên chuyến đi")
    .fill("Finance and activity regression");
  await expect(
    tripForm.getByLabel("Điểm đến", { exact: true }),
  ).toHaveAttribute("maxlength", "120");
  await tripForm.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  const today = dateOffset(0),
    tomorrow = dateOffset(1);
  await tripForm.getByLabel("Ngày đi", { exact: true }).fill(today);
  await tripForm.getByLabel("Ngày về", { exact: true }).fill(tomorrow);
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/trips",
  );
  await tripForm.getByRole("button", { name: "Lưu", exact: true }).click();
  const tripResponse = await created;
  expect(tripResponse.status()).toBe(201);
  const { data: trip } = await tripResponse.json();
  const ownerHeaders = {
    authorization: (await tripResponse.request().allHeaders()).authorization,
  };
  const tripApi = appOrigin + "/api/trips/" + trip.id;
  await expect(page).toHaveURL(/\/itinerary$/);

  await page.getByRole("button", { name: /Ngày 2/ }).click();
  await page.getByRole("link", { name: "Hôm nay", exact: true }).click();
  await page.getByRole("button", { name: "Thêm hoạt động" }).click();
  const activity = page.getByRole("dialog");
  await expect(activity.getByLabel("Ngày", { exact: true })).toHaveValue(today);
  await expect(activity.getByLabel("Ghi chú")).toHaveAttribute(
    "maxlength",
    "2000",
  );
  await activity.getByLabel("Tên hoạt động").fill("Bữa sáng hôm nay");
  await activity.getByLabel("Giờ", { exact: true }).fill("08:00");
  await activity.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText("08:00 · Bữa sáng hôm nay")).toBeVisible();

  // Prepare a legitimate historical/API expense whose participant order is
  // opposite the member list and category isn't one of today's UI presets.
  // These are synthetic accounts in the loopback-only E2E fixture.
  const invite = await request.post(tripApi + "/invites", {
    headers: ownerHeaders,
    data: {},
  });
  expect(invite.status()).toBe(201);
  const { data: token } = await invite.json();
  const mockHeaders = { apikey: "sb_publishable_e2e_fixture" };
  const email = "minh@example.invalid";
  expect(
    (
      await request.post(mockOrigin + "/auth/v1/otp", {
        headers: mockHeaders,
        data: { email },
      })
    ).ok(),
  ).toBe(true);
  const verify = await request.post(mockOrigin + "/auth/v1/verify", {
    headers: mockHeaders,
    data: { email, token: "123456", type: "email" },
  });
  expect(verify.ok()).toBe(true);
  const member = await verify.json();
  const accept = await request.post(
    appOrigin + "/api/invites/" + token + "/accept",
    {
      headers: { authorization: "Bearer " + member.access_token },
      data: {},
    },
  );
  expect(accept.ok()).toBe(true);
  const current = await request.get(tripApi, { headers: ownerHeaders });
  expect(current.ok()).toBe(true);
  const { data: joined } = await current.json();
  const people = [member.user.id, joined.owner];
  const expense = await request.post(tripApi + "/expenses", {
    headers: { ...ownerHeaders, "If-Match": '"' + joined.version + '"' },
    data: {
      name: "Taxi cũ",
      amount: 101,
      payer: joined.owner,
      people,
      date: today,
      category: "Phí tham quan",
    },
  });
  expect(expense.status()).toBe(201);

  await page.goto("/trips/" + trip.id + "/expenses");
  await expect(page.getByText(/Minh → Lan · 51 ₫/)).toBeVisible();
  // Noncanonical display text and saved value survive, but its icon follows
  // the same "Khác" grouping used by the chart and filter.
  await expect(
    page
      .locator(".expense-entry")
      .filter({ hasText: "Taxi cũ" })
      .locator('[data-expense-category-icon="Khác"] svg'),
  ).toBeVisible();
  await page
    .locator(".expense-entry")
    .filter({ hasText: "Taxi cũ" })
    .getByRole("button", { name: "Sửa", exact: true })
    .click();
  const form = page.getByRole("dialog");
  await expect(form.getByRole("checkbox").first()).toHaveAccessibleName("Minh");
  await expect(
    form.getByRole("combobox", { name: "Danh mục", exact: true }),
  ).toHaveValue("Phí tham quan");
  await expect(
    form.locator('[data-expense-category-icon="Khác"] svg'),
  ).toBeVisible();
  await expect(
    form.getByText("50 ₫ mỗi người · 1 người đầu thêm 1 ₫"),
  ).toBeVisible();
  await form.getByLabel("Tên khoản chi").fill("Taxi đã đổi tên");
  const patched = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      new URL(response.url()).pathname.startsWith("/api/expenses/"),
  );
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  const updated = await patched;
  expect(updated.ok()).toBe(true);
  const { data: result } = await updated.json();
  expect(result.expenses[0]).toMatchObject({
    name: "Taxi đã đổi tên",
    people,
    category: "Phí tham quan",
  });
  await expect(page.getByText(/Minh → Lan · 51 ₫/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Minh → Lan · 51 ₫/)).toBeVisible();
  await expect(
    page.locator(".expense-entry").filter({ hasText: "Taxi đã đổi tên" }),
  ).toContainText("Phí tham quan");
});
