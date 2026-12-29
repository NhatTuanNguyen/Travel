import { expect, test, type Page } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const widths = [320, 375, 390, 430, 768, 1280];
const dir = "test-results/ui-review";
const dateOffset = (days: number) =>
  new Date(Date.now() + days * 86400000 + 7 * 3600000)
    .toISOString()
    .slice(0, 10);

async function assertNoOverflow(page: Page, label: string) {
  const measured = await page.evaluate(() => ({
    viewport: innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  expect(
    measured.documentWidth,
    label + " document overflow",
  ).toBeLessThanOrEqual(measured.viewport + 1);
  expect(measured.bodyWidth, label + " body overflow").toBeLessThanOrEqual(
    measured.viewport + 1,
  );
}
async function audit(page: Page, label: string) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 839 });
    await assertNoOverflow(page, label + " " + width);
  }
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 839 });
    await page.screenshot({ path: dir + "/" + label + "-" + width + ".png" });
  }
  await page.setViewportSize({ width: 375, height: 839 });
}
async function createTrip(
  page: Page,
  name: string,
  start?: string,
  end?: string,
) {
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Tên chuyến đi").fill(name);
  await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  await dialog.getByLabel("Ngân sách (₫)").fill("5000000");
  if (start) await dialog.getByLabel("Ngày đi", { exact: true }).fill(start);
  if (end) await dialog.getByLabel("Ngày về", { exact: true }).fill(end);
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Lịch trình", exact: true }),
  ).toBeVisible();
}
async function home(page: Page) {
  await page.getByRole("link", { name: "ViVu, trang chủ" }).click();
  await expect(page.getByRole("heading", { name: /Xin chào/ })).toBeVisible();
}
async function tab(page: Page, label: string) {
  await page
    .getByRole("navigation", { name: "Điều hướng chuyến đi" })
    .getByRole("link", { name: label, exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: label, exact: true }),
  ).toBeVisible();
}
test("mobile-first visual review across account, dashboard, trip screens and sheets", async ({
  page,
  context,
}) => {
  test.setTimeout(360_000); // Six responsive widths across all user flows.
  await page.setViewportSize({ width: 375, height: 839 });
  await context.grantPermissions(["camera"]);
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  await page.goto("/trips");
  await audit(page, "01-login");
  await page.getByLabel("Email", { exact: true }).fill("minh@example.invalid");
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await expect(page.getByRole("textbox", { name: /Mã gửi đến/ })).toBeVisible();
  await audit(page, "02-otp");
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Xin chào/ })).toBeVisible();
  const trigger = page.getByRole("button", { name: "Tài khoản", exact: true });
  await expect(
    page.getByRole("link", { name: "Cài đặt", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Đăng xuất", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Điều hướng chuyến đi" }),
  ).toHaveCount(0);
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByRole("link", { name: "Hồ sơ", exact: true }),
  ).toBeVisible();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 839 });
    const panel = await page.locator(".account-popover").boundingBox();
    expect(panel?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((panel?.x ?? 0) + (panel?.width ?? 0)).toBeLessThanOrEqual(
      width + 1,
    );
    expect(panel?.y ?? -1).toBeGreaterThanOrEqual(0);
    await assertNoOverflow(page, "account menu " + width);
  }
  await page.screenshot({ path: dir + "/03-account-menu-1280.png" });
  await page.setViewportSize({ width: 375, height: 839 });
  await page.screenshot({ path: dir + "/03-account-menu-375.png" });
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Hồ sơ", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page
    .locator(".dashboard-heading .eyebrow")
    .click({ position: { x: 5, y: 5 } });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  await page.getByRole("link", { name: "Hồ sơ", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Hồ sơ của bạn" }),
  ).toBeVisible();
  await page
    .getByLabel("Tên hiển thị")
    .fill("Nguyễn Nhật Tuấn - Một tên tài khoản dài để kiểm tra giao diện");
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.getByText("Đã lưu hồ sơ.")).toBeVisible();
  await audit(page, "04-profile");
  await home(page);
  await audit(page, "00-dashboard-empty");
  await expect(
    page.getByRole("searchbox", { name: "Tìm chuyến đi" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(page.locator(".shell")).toHaveAttribute("inert", "");
  await sheet.locator(".dialog-header h3").focus();
  await page.keyboard.press("Shift+Tab");
  await expect(sheet.getByRole("button", { name: "Lưu", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(sheet.getByRole("button", { name: "Đóng", exact: true })).toBeFocused();
  await audit(page, "00-create-trip-sheet");
  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(page.locator(".shell")).not.toHaveAttribute("inert", "");
  const activeName = "Đà Lạt - Chuyến đi mùa đông cùng những người bạn thân";
  // Hold the actual create request so controls can be checked mid-mutation.
  let releaseCreate: (() => void) | undefined;
  await page.route("**/api/trips", async (route) => {
    if (route.request().method() === "POST") {
      await new Promise<void>((resolve) => { releaseCreate = resolve; });
    }
    await route.continue();
  });
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const create = page.getByRole("dialog");
  await create.getByLabel("Tên chuyến đi").fill(activeName);
  await create.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  await create.getByLabel("Ngân sách (₫)").fill("5000000");
  try {
    await create.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect.poll(() => Boolean(releaseCreate)).toBe(true);
    await expect(create.getByLabel("Tên chuyến đi")).toBeDisabled();
    await expect(create.getByRole("button", { name: "Đóng", exact: true })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(create).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(create).toBeFocused();
  } finally {
    releaseCreate?.();
  }
  await expect(page.getByRole("heading", { name: "Lịch trình", exact: true })).toBeVisible();
  await page.unroute("**/api/trips");
  const tripUrl = page.url().replace(/\/itinerary$/, "");
  await expect(page.locator(".schedule-day-summary")).toContainText(
    "0 hoạt động",
  );
  await page.getByRole("button", { name: "Lên lịch ngày này" }).click();
  const activity = page.getByRole("dialog");
  await activity
    .getByLabel("Tên hoạt động")
    .fill("Ngắm hoàng hôn và thưởng thức cà phê");
  await activity.getByLabel("Giờ", { exact: true }).fill("23:45");
  await audit(page, "05-activity-sheet");
  await activity.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText(/23:45 · Ngắm hoàng hôn/)).toBeVisible();
  await expect(page.locator(".schedule-day-summary")).toContainText(
    "1 hoạt động",
  );
  await expect(page.locator(".activity-time")).toHaveText("23:45");
  await audit(page, "06-itinerary");
  await tab(page, "Hôm nay");
  await expect(page.getByText(/Ngắm hoàng hôn/).first()).toBeVisible();
  await audit(page, "07-today");
  await tab(page, "Chi phí");
  await page.getByRole("button", { name: "Ghi khoản chi" }).click();
  const expense = page.getByRole("dialog");
  await expense
    .getByLabel("Tên khoản chi")
    .fill("Cà phê và ăn tối tại quán có tên thật dài");
  await expense.getByLabel("Số tiền (₫)").fill("1500000");
  await audit(page, "08-expense-sheet");
  await expense.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(
    page.getByText("Cà phê và ăn tối tại quán có tên thật dài"),
  ).toBeVisible();
  await audit(page, "09-expenses");
  await tab(page, "Thành viên");
  await expect(
    page.getByRole("button", { name: "Cài đặt chuyến" }),
  ).toBeVisible();
  await audit(page, "10-members");
  await page.getByRole("button", { name: "Mời bạn", exact: true }).click();
  await page.getByRole("button", { name: "Tạo link mời" }).click();
  await expect(
    page.getByRole("dialog").locator("input[readonly]"),
  ).toBeVisible();
  await audit(page, "10-invite-sheet");
  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  await tab(page, "Album");
  await expect(
    page.getByRole("heading", { name: "Chưa có ảnh" }),
  ).toBeVisible();
  await audit(page, "11-album");
  await page.getByRole("link", { name: "Mở camera Pose Overlay" }).click();
  await expect(page.getByRole("button", { name: "Bật camera" })).toBeVisible();
  await audit(page, "12-camera");
  await page.getByRole("button", { name: "Bật camera" }).click();
  await expect
    .poll(() =>
      page.locator("video").evaluate((v) => (v as HTMLVideoElement).videoWidth),
    )
    .toBeGreaterThan(0);
  await page.screenshot({ path: dir + "/12-camera-live-375.png" });
  await page.getByRole("button", { name: "Chụp ảnh" }).click();
  await expect(page.getByTestId("clean-preview")).toBeVisible();
  await page.screenshot({ path: dir + "/12-camera-preview-375.png" });
  await page.getByRole("button", { name: "Lưu album" }).click();
  await expect(page.getByRole("button", { name: "Đã lưu" })).toBeDisabled();
  await page.getByRole("link", { name: "Xem album chuyến đi" }).click();
  await expect(
    page.getByRole("heading", { name: "Album", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Ảnh trong album chuyến đi" }),
  ).toBeVisible();
  await audit(page, "12-album-populated");
  await tab(page, "Lịch trình");
  await page.getByRole("link", { name: "Chuẩn bị hành lý" }).click();
  await page.getByRole("button", { name: "Thêm gợi ý theo điểm đến" }).click();
  await expect(
    page.getByRole("checkbox", { name: "CCCD / hộ chiếu", exact: true }),
  ).toBeVisible();
  await audit(page, "13-packing");
  await tab(page, "Lịch trình");
  await page.getByRole("link", { name: "Tổng hợp & xuất" }).click();
  await expect(
    page.getByRole("heading", { name: "Tổng hợp & xuất chuyến đi" }),
  ).toBeVisible();
  await audit(page, "14-summary");
  await home(page);
  await createTrip(
    page,
    "Hành trình tương lai",
    dateOffset(30),
    dateOffset(34),
  );
  await home(page);
  await createTrip(page, "Kỷ niệm chuyến cũ", dateOffset(-34), dateOffset(-30));
  await home(page);
  await expect(
    page.getByRole("heading", { name: "Sắp tới", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Đã kết thúc", exact: true }),
  ).toBeVisible();
  // The selected feature is not duplicated as a second card.
  await expect(
    page.getByRole("heading", { name: activeName, exact: true }),
  ).toHaveCount(1);
  const tripsHeading = page.getByRole("heading", { name: /Chuyến đi của tôi/ });
  const demo = page.getByRole("region", { name: "Chuyến đi mẫu" });
  await expect(demo).toBeVisible();
  await expect(demo.getByLabel("Ngày bắt đầu bản sao")).not.toBeVisible();
  await demo.getByText("Sao chép nhanh", { exact: true }).click();
  await expect(demo.getByLabel("Ngày bắt đầu bản sao")).toBeVisible();
  await demo.getByText("Sao chép nhanh", { exact: true }).click();
  expect(
    await tripsHeading.evaluate((heading) => {
      const sample = document.querySelector(
        'section[aria-label="Chuyến đi mẫu"]',
      );
      return Boolean(
        sample &&
        heading.compareDocumentPosition(sample) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      );
    }),
  ).toBe(true);
  await audit(page, "15-dashboard-groups");
  await page
    .getByRole("searchbox", { name: "Tìm chuyến đi" })
    .fill("ky niem chuyen cu");
  await expect(
    page.getByRole("heading", {
      name: "Kỷ niệm chuyến cũ",
      exact: true,
      level: 3,
    }),
  ).toBeVisible();
  await page.getByRole("searchbox", { name: "Tìm chuyến đi" }).fill("");
  await trigger.click();
  await page.getByRole("link", { name: "Cài đặt", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Cài đặt tài khoản" }),
  ).toBeVisible();
  await audit(page, "16-settings");
  await page.goto(tripUrl + "/members");
  await expect(
    page.getByRole("heading", { name: "Thành viên", exact: true }),
  ).toBeVisible();
  await trigger.click();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/login/);
});
