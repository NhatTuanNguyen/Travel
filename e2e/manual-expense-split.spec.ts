import { expect, test, type Page, type BrowserContext } from "@playwright/test";
import { readFile } from "node:fs/promises";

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
async function login(page: Page, email: string) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
}

test("manual split validates exact amounts, edits safely, exports details and member confirms settlement", async ({
  page,
  browser,
  context,
  request,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await localOnly(context);
  await page.goto("/trips");
  await login(page, "lan@example.invalid");
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const create = page.getByRole("dialog");
  await create.getByLabel("Tên chuyến đi").fill("Kiểm thử chia riêng");
  await create.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  const created = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname === "/api/trips",
  );
  await create.getByRole("button", { name: "Lưu", exact: true }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { data: trip } = await response.json();
  const ownerHeaders = {
    authorization: (await response.request().allHeaders()).authorization,
  };
  const tripApi = appOrigin + "/api/trips/" + trip.id;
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
  const actor = await verify.json();
  expect(
    (
      await request.post(appOrigin + "/api/invites/" + token + "/accept", {
        headers: { authorization: "Bearer " + actor.access_token },
        data: {},
      })
    ).ok(),
  ).toBe(true);

  const expensesPath = "/trips/" + trip.id + "/expenses";
  await page.goto(expensesPath);
  await expect(page.getByText("Chưa có khoản chi. Ghi khoản chi đầu tiên để bắt đầu.")).toBeVisible();
  await expect(page.getByText("Đã cân bằng chi phí.", { exact: true })).toHaveCount(0);
  await expect(page.locator(".expense-member-card")).toHaveCount(0);
  await page.getByRole("button", { name: "Thêm khoản đầu tiên" }).click();
  let form = page.getByRole("dialog");
  await form.getByLabel("Tên khoản chi").fill("Bữa ăn chia riêng");
  await form.getByLabel("Số tiền (₫)", { exact: true }).fill("1000");
  await form.getByRole("button", { name: "Bỏ chọn tất cả" }).click();
  await expect(form.getByText("0/2 đã chọn")).toBeVisible();
  await expect(form.getByText("Chọn ít nhất một thành viên.")).toBeVisible();
  await form.getByRole("button", { name: "Chọn tất cả", exact: true }).click();
  await expect(form.getByText("2/2 đã chọn")).toBeVisible();
  await form.getByRole("radio", { name: "Nhập từng người" }).check();
  await expect(form.getByLabel("Số tiền của Lan (₫)")).toHaveValue("500");
  await expect(form.getByLabel("Số tiền của Minh (₫)")).toHaveValue("500");
  await form.getByLabel("Số tiền của Lan (₫)").fill("100");
  await form.getByLabel("Số tiền của Minh (₫)").fill("800");
  await form.getByRole("button", { name: "Bỏ chọn tất cả" }).click();
  await expect(form.getByText("0/2 đã chọn")).toBeVisible();
  await form.getByRole("button", { name: "Chọn tất cả", exact: true }).click();
  await expect(form.getByLabel("Số tiền của Lan (₫)")).toHaveValue("100");
  await expect(form.getByLabel("Số tiền của Minh (₫)")).toHaveValue("800");
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText(
    "Tổng tiền chia riêng phải bằng",
  );
  await form.getByLabel("Số tiền của Minh (₫)").fill("900");
  await expect(form.getByText("Tổng tiền đã khớp.")).toBeVisible();
  if (process.env.VIVU_CUSTOM_SPLIT_SCREENSHOT) {
    await form.getByLabel("Số tiền của Minh (₫)").scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.VIVU_CUSTOM_SPLIT_SCREENSHOT });
  }
  const added = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname.endsWith("/expenses"),
  );
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  const inserted = await added;
  expect(inserted.status()).toBe(201);
  expect((await inserted.json()).data.expenses[0].shares).toEqual([100, 900]);
  await expect(
    page.getByText("Minh → Lan · 900 ₫", { exact: true }),
  ).toBeVisible();
  // Keep the member breakdown before settlement; the searchable expense
  // ledger belongs at the bottom, including after any payment history.
  const expenseSections = page.locator(".expenses-page > .screen-group > h2");
  await expect(expenseSections).toHaveText([
    "Chi tiêu từng thành viên",
    "Cần thanh toán",
    "Lịch sử chi tiêu",
  ]);
  const lan = page
    .locator(".expense-member-card")
    .filter({ hasText: "Lan (Bạn)" });
  const minh = page.locator(".expense-member-card").filter({ hasText: "Minh" });
  await expect(lan.getByText("Cần được nhận", { exact: true })).toBeVisible();
  await expect(lan.getByText("900 ₫", { exact: true })).toBeVisible();
  await expect(minh.getByText("Cần trả", { exact: true })).toBeVisible();
  await expect(
    minh
      .locator("dl div")
      .filter({ hasText: "Cần trả" })
      .getByText("900 ₫", { exact: true }),
  ).toBeVisible();
  if (process.env.VIVU_EXPENSE_SUMMARY_SCREENSHOT)
    await page.screenshot({
      path: process.env.VIVU_EXPENSE_SUMMARY_SCREENSHOT,
    });

  // Narrow mobile devices must retain readable amounts and the action,
  // without a horizontal page scroll or hiding the category legend.
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(lan.getByText("Cần được nhận", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Chi theo danh mục", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".spending-legend")).toContainText("1.000 ₫");
    const chart = await page.locator(".spending-chart [aria-hidden=true]").first().boundingBox();
    expect(chart?.height).toBe(width <= 580 ? 12 : 136);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    if (width < 480) {
      const spacing = await page
        .locator(".expense-member-card")
        .evaluateAll(
          (cards) =>
            cards[1].getBoundingClientRect().top -
            cards[0].getBoundingClientRect().bottom,
        );
      expect(spacing).toBeGreaterThanOrEqual(8);
      expect(spacing).toBeLessThanOrEqual(16);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });

  const entry = page
    .locator(".expense-entry")
    .filter({ hasText: "Bữa ăn chia riêng" });
  await entry.getByRole("button", { name: "Sửa", exact: true }).click();
  form = page.getByRole("dialog");
  await expect(
    form.getByRole("radio", { name: "Nhập từng người" }),
  ).toBeChecked();
  await expect(form.getByLabel("Số tiền của Minh (₫)")).toHaveValue("900");
  await form.getByLabel("Tên khoản chi").fill("Bữa ăn đã sửa");
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(
    page.locator(".expense-entry").filter({ hasText: "Bữa ăn đã sửa" }),
  ).toContainText("Chia riêng:");
  await expect(
    page.getByText("Minh → Lan · 900 ₫", { exact: true }),
  ).toBeVisible();
  const renamed = page
    .locator(".expense-entry")
    .filter({ hasText: "Bữa ăn đã sửa" });
  // Switching modes explicitly clears the old custom allocation. Switching
  // back seeds equal amounts, permits zero, and remains exact.
  await renamed.getByRole("button", { name: "Sửa", exact: true }).click();
  form = page.getByRole("dialog");
  await form.getByRole("radio", { name: "Chia đều", exact: true }).check();
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(
    page.getByText("Minh → Lan · 500 ₫", { exact: true }),
  ).toBeVisible();
  await renamed.getByRole("button", { name: "Sửa", exact: true }).click();
  form = page.getByRole("dialog");
  await form.getByRole("radio", { name: "Nhập từng người" }).check();
  await form.getByLabel("Số tiền của Lan (₫)").fill("0");
  await form.getByLabel("Số tiền của Minh (₫)").fill("1000");
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(
    page.getByText("Minh → Lan · 1.000 ₫", { exact: true }),
  ).toBeVisible();
  await renamed.getByRole("button", { name: "Sửa", exact: true }).click();
  form = page.getByRole("dialog");
  await expect(form.getByLabel("Số tiền của Lan (₫)")).toHaveValue("0");
  await form.getByLabel("Số tiền của Lan (₫)").fill("100");
  await form.getByLabel("Số tiền của Minh (₫)").fill("900");
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(
    page.getByText("Minh → Lan · 900 ₫", { exact: true }),
  ).toBeVisible();

  await page.goto("/trips/" + trip.id + "/summary");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV chi phí" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).toContain("Lan: 100; Minh: 900");

  // A real second authenticated UI session can confirm its own outgoing
  // payment. Another reload sees the same net-zero and single history row.
  const other = await browser.newContext();
  try {
    await localOnly(other);
    const member = await other.newPage();
    await member.goto(expensesPath);
    await login(member, email);
    await expect(
      member.getByText("Minh → Lan · 900 ₫", { exact: true }),
    ).toBeVisible();
    member.once("dialog", (d) => d.accept());
    await member
      .getByRole("button", { name: "Đã chuyển", exact: true })
      .click();
    await expect(
      member.getByText("Đã cân bằng chi phí.", { exact: true }),
    ).toBeVisible();
    await member.reload();
    await expect(
      member.getByText("Đã cân bằng chi phí.", { exact: true }),
    ).toBeVisible();
    await expect(
      member.getByRole("button", { name: "Đã chuyển", exact: true }),
    ).toHaveCount(0);
    await expect(
      member
        .locator(".expense-member-card")
        .getByText("Đã cân bằng", { exact: true }),
    ).toHaveCount(2);
    await page.goto(expensesPath);
    await expect(
      page.getByText("Đã cân bằng chi phí.", { exact: true }),
    ).toBeVisible();
    const history = page
      .getByRole("heading", { name: "Lịch sử thanh toán" })
      .locator("..");
    await expect(history.locator(".debt-row")).toHaveCount(1);
    await expect(history.locator(".debt-row")).toContainText("900 ₫");
    await expect(expenseSections).toHaveText([
      "Chi tiêu từng thành viên",
      "Cần thanh toán",
      "Lịch sử thanh toán",
      "Lịch sử chi tiêu",
    ]);
  } finally {
    await other.close();
  }
});
