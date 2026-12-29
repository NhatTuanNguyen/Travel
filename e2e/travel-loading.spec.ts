import { test, expect, type Page } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

// Hold the real application's initial list request instead of mocking the
// loading component itself. Both dashboard and deep links are exercised.
async function holdList(page: Page) {
  let release!: () => void;
  let hits = 0;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const pending: Promise<void>[] = [];
  const pattern = "**/api/trips";
  await page.route(pattern, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    hits++;
    const task = gate.then(async () => {
      try { await route.continue(); } catch (error) {
        if (!(error instanceof Error) || !/already handled|closed|aborted/i.test(error.message)) throw error;
      }
    });
    pending.push(task);
    await task;
  });
  return {
    hits: () => hits,
    done: async () => {
      release();
      await Promise.all(pending);
      await page.unroute(pattern);
    },
  };
}

async function assertLoading(page: Page, view: "dashboard" | "trip") {
  const loading = page.getByTestId("travel-loading");
  await expect(loading).toBeVisible();
  await expect(loading).toHaveAttribute("data-loading-view", view);
  await expect(loading.getByRole("status")).toContainText("Đang tải chuyến đi…");
  await expect(loading.locator('a,button,input,select,textarea')).toHaveCount(0);
  expect(await loading.locator("[data-loading-placeholder]").count()).toBeGreaterThan(12);
  expect(await loading.locator("[data-loading-placeholder]").evaluateAll((items) =>
    items.every((item) => Boolean(item.closest('[aria-hidden="true"]'))),
  )).toBe(true);
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 839 });
    const metrics = await page.evaluate(() => {
      const shell = document.querySelector<HTMLElement>('[data-testid="travel-loading"]')!;
      const status = shell.querySelector('[role="status"]')!.getBoundingClientRect();
      const bounds = shell.getBoundingClientRect();
      return {
        viewport: innerWidth,
        scroll: document.documentElement.scrollWidth,
        left: status.left,
        right: status.right,
        shellLeft: bounds.left,
        shellRight: bounds.right,
        outerPadding: getComputedStyle(shell).paddingLeft,
      };
    });
    expect(metrics.scroll).toBeLessThanOrEqual(metrics.viewport + 1);
    expect(metrics.left).toBeGreaterThanOrEqual(0);
    expect(metrics.right).toBeLessThanOrEqual(metrics.viewport + 1);
    expect(Math.abs(metrics.shellLeft)).toBeLessThan(1);
    expect(Math.abs(metrics.shellRight - metrics.viewport)).toBeLessThan(1);
    expect(metrics.outerPadding).toBe("0px");
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  const motion = await loading.locator("[data-loading-placeholder]").evaluateAll((nodes) =>
    nodes.every((node) => getComputedStyle(node).animationName === "none"),
  );
  expect(motion).toBe(true);
  expect(await loading.getByRole("status").locator(':scope > span[aria-hidden="true"]').evaluate((spinner) =>
    getComputedStyle(spinner).animationName,
  )).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 375, height: 839 });
  await page.screenshot({ path: "test-results/travel-loading-" + view + ".png" });
}

test("first-load skeleton reflects dashboard and trip on slow data without exposing private content", async ({ page, context }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 375, height: 839 });
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort(),
  );
  await page.goto("/trips");
  await page.getByLabel("Email", { exact: true }).fill("navigation@example.invalid");
  await page.getByRole("button", { name: "Gửi mã đăng nhập", exact: true }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  const first = await holdList(page);
  try {
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect.poll(first.hits, { timeout: 45_000 }).toBeGreaterThan(0);
    await assertLoading(page, "dashboard");
    await expect(page.getByText(/Xin chào,/)).toHaveCount(0);
  } finally {
    await first.done();
  }
  await expect(page.getByTestId("travel-loading")).toHaveCount(0);
  await page.getByRole("button", { name: "Tạo chuyến đi", exact: true }).click();
  const tripName = "Private trip " + crypto.randomUUID().slice(0, 8);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên chuyến đi" }).fill(tripName);
  await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page).toHaveURL(/\/itinerary$/);
  await expect(page.locator(".trip-context-line").getByText(tripName, { exact: true })).toBeVisible();
  const tripUrl = page.url();

  const second = await holdList(page);
  try {
    await page.goto(tripUrl, { waitUntil: "domcontentloaded" });
    await expect.poll(second.hits, { timeout: 45_000 }).toBeGreaterThan(0);
    await assertLoading(page, "trip");
    await expect(page.getByText(tripName, { exact: true })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Điều hướng chuyến đi" })).toHaveCount(0);
  } finally {
    await second.done();
  }
  await expect(page.getByTestId("travel-loading")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Lịch trình", exact: true })).toBeVisible();
  await expect(page.locator(".trip-context-line").getByText(tripName, { exact: true })).toBeVisible();
});
