import { test, expect, type BrowserContext, type Page } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const localOnly = (context: BrowserContext) =>
  context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );

const authAlert = (page: Page) => page.locator(".login-card [role=alert]");

const login = async (page: Page, email: string, password: string) => {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
};

test("register a verified account, preserve destination and sign in with password and SSR cookies", async ({
  browser,
  page,
  context,
}) => {
  await localOnly(context);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login\?next=%2Fprofile/);
  await expect(page.getByLabel("Mật khẩu", { exact: true })).toBeVisible();
  const primary = await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .boundingBox();
  const otp = await page
    .getByRole("button", { name: "Gửi mã đăng nhập", exact: true })
    .boundingBox();
  expect(primary && otp && primary.y < otp.y).toBeTruthy();
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(
    page.getByRole("heading", { name: "Tạo tài khoản" }),
  ).toBeVisible();
  const email = "new-password@example.invalid";
  const password = "Fixture-New-Password!";
  await page.getByLabel("Tên hiển thị (không bắt buộc)").fill("Đi cùng ViVu");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page
    .getByLabel("Nhập lại mật khẩu", { exact: true })
    .fill("MismatchPassword!");
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await expect(authAlert(page)).toHaveText("Hai mật khẩu không khớp.");
  await page.getByLabel("Nhập lại mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Xác nhận email" }),
  ).toBeVisible();
  await expect(page.getByText(/Nếu có thể đăng ký/)).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  // No usable session before the account is confirmed.
  const unconfirmed = await context.request.get(appOrigin + "/profile", {
    maxRedirects: 0,
  });
  expect(unconfirmed.status()).toBe(307);
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("000000");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(authAlert(page)).toContainText("hết hạn");
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(
    page.getByRole("heading", { name: "Đi cùng ViVu" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Đi cùng ViVu" }),
  ).toBeVisible();

  const signIn = await browser.newContext({ baseURL: appOrigin });
  try {
    await localOnly(signIn);
    const another = await signIn.newPage();
    await another.goto("/profile");
    await login(another, email, "Wrong-Fixture-Password!");
    const generic = await authAlert(another).textContent();
    expect(generic).toContain("Email hoặc mật khẩu không đúng");
    await login(
      another,
      "does-not-exist@example.invalid",
      "Wrong-Fixture-Password!",
    );
    await expect(authAlert(another)).toHaveText(generic!);
    await login(another, email, password);
    await expect(another).toHaveURL(/\/profile$/);
    await expect(
      another.getByRole("heading", { name: "Đi cùng ViVu" }),
    ).toBeVisible();
  } finally {
    await signIn.close();
  }
});

test("recover password by email code, protect reset page and reject old password", async ({
  browser,
  page,
  context,
}) => {
  await localOnly(context);
  await page.goto("/reset-password?next=%2Fprofile");
  await expect(page).toHaveURL(/\/login\?next=%2Fprofile/);
  await page.getByRole("button", { name: "Quên mật khẩu?" }).click();
  const email = "recover@example.invalid";
  const password = "Fixture-Recovered-Password!";
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page
    .getByRole("button", { name: "Gửi mã đặt lại", exact: true })
    .click();
  await expect(page.getByText(/Nếu có tài khoản liên kết/)).toBeVisible();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Xác nhận mã", exact: true }).click();
  await expect(page).toHaveURL(/\/reset-password\?next=%2Fprofile/);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Đặt mật khẩu mới" }),
  ).toBeVisible();
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill(password);
  await page
    .getByLabel("Nhập lại mật khẩu mới", { exact: true })
    .fill("MismatchPassword!");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await expect(authAlert(page)).toHaveText("Hai mật khẩu không khớp.");
  await page
    .getByLabel("Nhập lại mật khẩu mới", { exact: true })
    .fill(password);
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("heading", { name: "Phục hồi" })).toBeVisible();

  const signIn = await browser.newContext({ baseURL: appOrigin });
  try {
    await localOnly(signIn);
    const another = await signIn.newPage();
    await another.goto("/profile");
    await login(another, email, "Fixture-Old-Password!");
    await expect(authAlert(another)).toContainText(
      "Email hoặc mật khẩu không đúng",
    );
    await login(another, email, password);
    await expect(another).toHaveURL(/\/profile$/);
    await expect(
      another.getByRole("heading", { name: "Phục hồi" }),
    ).toBeVisible();
  } finally {
    await signIn.close();
  }
});

test("registration and recovery never reveal whether an account exists", async ({
  page,
  context,
  browser,
}) => {
  await localOnly(context);
  await page.goto("/login");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await page.getByLabel("Email", { exact: true }).fill("lan@example.invalid");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("Fixture-Duplicate!");
  await page
    .getByLabel("Nhập lại mật khẩu", { exact: true })
    .fill("Fixture-Duplicate!");
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await expect(page.getByText(/Nếu có thể đăng ký/)).toBeVisible();
  await expect(authAlert(page)).toHaveCount(0);

  const recovery = await browser.newContext({ baseURL: appOrigin });
  try {
    await localOnly(recovery);
    const unknown = await recovery.newPage();
    await unknown.goto(appOrigin + "/login");
    await unknown.getByRole("button", { name: "Quên mật khẩu?" }).click();
    await unknown
      .getByLabel("Email", { exact: true })
      .fill("unknown-recovery@example.invalid");
    await unknown
      .getByRole("button", { name: "Gửi mã đặt lại", exact: true })
      .click();
    await expect(unknown.getByText(/Nếu có tài khoản liên kết/)).toBeVisible();
    await expect(authAlert(unknown)).toHaveCount(0);
  } finally {
    await recovery.close();
  }
});
