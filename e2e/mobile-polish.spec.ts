import { expect, test } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const dateOffset = (days: number) =>
  new Date(Date.now() + days * 86400000 + 25200000).toISOString().slice(0, 10);

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 375, height: 812 },
});

test("mobile login reveal, touch form focus, future date and selected timeline day", async ({
  page,
  context,
}) => {
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  await page.goto("/trips");
  const pass = page.getByLabel("Mật khẩu", { exact: true });
  await pass.fill("test-password");
  await page
    .getByRole("button", { name: "Hiện mật khẩu", exact: true })
    .click();
  await expect(pass).toHaveAttribute("type", "text");
  await expect(pass).toHaveValue("test-password");
  await page.getByRole("button", { name: "Ẩn mật khẩu", exact: true }).click();
  await expect(pass).toHaveAttribute("type", "password");
  await expect(pass).toHaveValue("test-password");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await page
    .getByLabel("Email", { exact: true })
    .fill("mobile-polish@example.invalid");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill("Fixture-Mobile-Password!");
  await page
    .getByLabel("Nhập lại mật khẩu", { exact: true })
    .fill("Fixture-Mobile-Password!");
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Xin chào/ })).toBeVisible();
  await page.screenshot({
    path: "test-results/mobile-polish/dashboard-375.png",
  });
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toBeFocused();
  await dialog.getByLabel("Tên chuyến đi").fill("Hành trình di động");
  await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  const start = dialog.getByLabel("Ngày đi", { exact: true });
  const end = dialog.getByLabel("Ngày về", { exact: true });
  await start.fill(dateOffset(20));
  await expect(end).toHaveValue(dateOffset(20));
  await expect(end).toHaveAttribute("min", dateOffset(20));
  await start.fill(dateOffset(-20));
  await end.fill(dateOffset(0));
  for (const width of [320, 375, 430, 768, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBeTruthy();
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({
    path: "test-results/mobile-polish/create-trip-375.png",
  });
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Lịch trình", exact: true }),
  ).toBeVisible();
  const days = page.getByRole("group", { name: "Chọn ngày lịch trình" });
  const selected = days.locator('[aria-pressed="true"]');
  await expect(selected).toHaveAttribute("aria-current", "date");
  await expect
    .poll(async () => {
      const outer = await days.boundingBox(),
        inner = await selected.boundingBox();
      return (
        !!outer &&
        !!inner &&
        inner.x >= outer.x - 1 &&
        inner.x + inner.width <= outer.x + outer.width + 1
      );
    })
    .toBeTruthy();
  await expect(
    page.getByText("Bấm Thêm hoạt động để bắt đầu lên lịch cho ngày này."),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/mobile-polish/itinerary-375.png",
  });
});
