import { test, expect, type Page, type BrowserContext } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

async function signIn(page: Page, context: BrowserContext) {
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  await page.goto("/trips");
  await page.getByLabel("Email", { exact: true }).fill("minh@example.invalid");
  await page
    .getByRole("button", { name: "Gửi mã đăng nhập", exact: true })
    .click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Tạo chuyến đi" }),
  ).toBeVisible();
}
async function create(page: Page, name: string) {
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Tên chuyến đi").fill(name);
  await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page).toHaveURL(/\/itinerary$/);
}

test("a stalled refresh recovers without hiding the verified trip list", async ({
  page,
  context,
}) => {
  await signIn(page, context);
  await create(page, "Deadline read regression");
  await page
    .getByRole("link", { name: "Tất cả chuyến đi", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Deadline read regression",
      exact: true,
    }),
  ).toBeVisible();
  let held = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/trips", async (route) => {
    if (route.request().method() === "GET") {
      held++;
      await gate;
    }
    try {
      await route.continue();
    } catch {
      /* browser may have aborted this request */
    }
  });
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => held).toBeGreaterThan(0);
    await expect(
      page.getByText("Máy chủ phản hồi quá lâu. Vui lòng thử lại.", {
        exact: false,
      }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", {
        name: "Deadline read regression",
        exact: true,
      }),
    ).toBeVisible();
  } finally {
    release();
    await page.unroute("**/api/trips");
  }
  const warning = page.locator(".refresh-warning");
  // An already queued periodic/focus refresh can succeed as soon as the
  // network returns. Otherwise the user can explicitly retry. Do not fail
  // the browser test if the recovered state removes the button mid-click.
  if (await warning.isVisible()) {
    try {
      await warning
        .getByRole("button", { name: "Thử lại", exact: true })
        .click({ timeout: 3000 });
    } catch (error) {
      if (await warning.isVisible()) throw error;
    }
  }
  await expect(warning).toHaveCount(0);
  await expect(
    page.getByRole("heading", {
      name: "Deadline read regression",
      exact: true,
    }),
  ).toBeVisible();
});

for (const failure of ["abort", "gateway", "malformed"] as const) {
  test(`lost mutation response (${failure}) does not retry an already committed activity`, async ({
    page,
    context,
  }) => {
    await signIn(page, context);
    await create(page, "Deadline write regression " + failure);
    let writes = 0;
    const endpoint = "**/api/trips/*/activities";
    await page.route(endpoint, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      writes++;
      const result = await route.fetch();
      expect(result.status()).toBe(201);
      if (failure === "abort") await route.abort("failed");
      else if (failure === "gateway")
        await route.fulfill({
          status: 504,
          json: { error: "Gateway timeout" },
        });
      else await route.fulfill({ status: 201, json: { data: null } });
    });
    await page.getByRole("button", { name: "Thêm hoạt động" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Tên hoạt động").fill("Đã lưu nhưng mất phản hồi");
    await dialog.getByLabel("Giờ", { exact: true }).fill("09:00");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(
      dialog.getByText(/Thao tác có thể đã thành công/),
    ).toBeVisible();
    expect(writes).toBe(1);
    await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
    await expect(
      page.getByText("09:00 · Đã lưu nhưng mất phản hồi", { exact: true }),
    ).toHaveCount(1);
    expect(writes).toBe(1);
    await page.unroute(endpoint);
    await page.reload();
    await expect(
      page.getByText("09:00 · Đã lưu nhưng mất phản hồi", { exact: true }),
    ).toHaveCount(1);
  });
}
