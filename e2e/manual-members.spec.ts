import { test, expect, type Page, type BrowserContext } from "@playwright/test";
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
test("create and add offline member, explicitly link a guest through invitation", async ({
  page,
  browser,
  context,
}) => {
  test.setTimeout(180_000);
  await localOnly(context);
  await page.setViewportSize({ width: 375, height: 839 });
  await page.goto("/trips");
  await login(page, "lan@example.invalid");
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Tên chuyến đi").fill("Đà Lạt cùng bạn bè");
  await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  await dialog
    .getByRole("button", { name: "+ Thêm thành viên", exact: true })
    .click();
  await dialog
    .getByLabel("Tên thành viên 1", { exact: true })
    .fill("Bạn offline");
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page).toHaveURL(/\/trips\/[a-f0-9-]+\/itinerary$/);
  const tripUrl = page.url().replace(/\/itinerary$/, "");
  await page.goto(tripUrl + "/members");
  await expect(page.getByText("Bạn offline", { exact: true })).toBeVisible();
  await page
    .getByLabel("Thêm thành viên chưa có tài khoản")
    .fill("Bạn dự phòng");
  await page
    .getByRole("button", { name: "Thêm thành viên", exact: true })
    .click();
  await expect(page.getByText("Bạn dự phòng", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Chưa liên kết tài khoản", { exact: true }),
  ).toHaveCount(2);
  if (process.env.VIVU_MEMBERS_SCREENSHOT) {
    await page
      .getByLabel("Thêm thành viên chưa có tài khoản")
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.VIVU_MEMBERS_SCREENSHOT });
  }
  // A guest can owe a custom allocation before creating an account. The
  // second offline participant is selected but pays zero, by design.
  await page.getByRole("link", { name: "Chi phí", exact: true }).click();
  await page.getByRole("button", { name: "Ghi khoản chi" }).click();
  const expense = page.getByRole("dialog");
  await expense
    .getByLabel("Tên khoản chi")
    .fill("Bữa ăn của thành viên offline");
  await expense.getByLabel("Số tiền (₫)", { exact: true }).fill("1000");
  await expense.getByRole("radio", { name: "Nhập từng người" }).check();
  await expense.getByLabel("Số tiền của Lan (₫)").fill("300");
  await expense.getByLabel("Số tiền của Bạn offline (₫)").fill("700");
  await expense.getByLabel("Số tiền của Bạn dự phòng (₫)").fill("0");
  await expect(expense.getByText("Tổng tiền đã khớp.")).toBeVisible();
  await expense.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(
    page.getByText("Bạn offline → Lan · 700 ₫", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Thành viên", exact: true }).click();
  await page.getByRole("button", { name: "Mời bạn" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Tạo link mời" }).click();
  const inviteInput = dialog.locator("input[readonly]");
  await expect(inviteInput).toBeVisible();
  const invite = await inviteInput.inputValue();
  const guestContext = await browser.newContext({
    viewport: { width: 375, height: 839 },
  });
  try {
    await localOnly(guestContext);
    const guest = await guestContext.newPage();
    await guest.goto(invite);
    await login(guest, "minh@example.invalid");
    await expect(
      guest.getByRole("button", { name: "Tham gia" }),
    ).toBeDisabled();
    await guest
      .getByRole("radio", { name: "Liên kết với Bạn offline" })
      .check();
    if (process.env.VIVU_MEMBER_LINK_SCREENSHOT) {
      await guest.screenshot({ path: process.env.VIVU_MEMBER_LINK_SCREENSHOT });
    }
    await guest.getByRole("button", { name: "Tham gia" }).click();
    await expect(guest).toHaveURL(/\/itinerary$/);
    await guest.goto(tripUrl + "/members");
    await expect(
      guest.getByText("Bạn offline (bạn)", { exact: true }),
    ).toBeVisible();
    await expect(
      guest.getByText("Chưa liên kết tài khoản", { exact: true }),
    ).toHaveCount(1);
    await expect(
      guest.getByRole("button", { name: "Thêm thành viên", exact: true }),
    ).toHaveCount(0);
    await guest.getByRole("link", { name: "Chi phí", exact: true }).click();
    await expect(
      guest.getByText("Bạn offline → Lan · 700 ₫", { exact: true }),
    ).toBeVisible();
    await expect(
      guest
        .locator(".expense-entry")
        .filter({ hasText: "Bữa ăn của thành viên offline" }),
    ).toContainText("Bạn offline · 700 ₫");
    guest.once("dialog", (d) => d.accept());
    await guest.getByRole("button", { name: "Đã chuyển", exact: true }).click();
    await expect(
      guest.getByText("Đã cân bằng chi phí.", { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByText("Chưa liên kết tài khoản", { exact: true }),
    ).toHaveCount(1);
    await expect(page.getByText("Bạn offline", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Chi phí", exact: true }).click();
    await expect(
      page.getByText("Đã cân bằng chi phí.", { exact: true }),
    ).toBeVisible();
  } finally {
    await guestContext.close();
  }
});
