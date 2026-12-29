import { test, expect } from "@playwright/test";
const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

test("unavailable invitations preserve authentication and trip navigation", async ({ page, context }) => {
  await context.route("**/*", route =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue() : route.abort(),
  );
  await page.goto("/invite/00000000-0000-4000-8000-000000009999");
  await page.getByLabel("Email", { exact: true }).fill("lan@example.invalid");
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.locator(".invite-card")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tham gia", exact: true })).toHaveCount(0);
  await page.goto("/invite/not-a-valid-link");
  await expect(page.locator(".invite-card")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tham gia", exact: true })).toHaveCount(0);
  await page.goto("/trips");
  await expect(page.getByRole("button", { name: "Tạo chuyến đi" }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/trips$/);
});
