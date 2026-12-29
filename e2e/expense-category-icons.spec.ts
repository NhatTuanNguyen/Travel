import { test, expect } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const categories = ["Ăn uống", "Di chuyển", "Lưu trú", "Vui chơi", "Khác"];
const icon = (category: string) => `[data-expense-category-icon="${category}"]`;

test("expense category icons match entries, the breakdown, and native form/filter controls", async ({
  page,
  context,
  request,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 320, height: 844 });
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
  const create = page.getByRole("dialog");
  await create.getByLabel("Tên chuyến đi").fill("Icon danh mục");
  await create.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  const created = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname === "/api/trips",
  );
  await create.getByRole("button", { name: "Lưu", exact: true }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  let { data: trip } = await response.json();
  const authorization = (await response.request().allHeaders()).authorization;
  const path = "/trips/" + trip.id + "/expenses";

  // Seed one expense per category through the real local API.
  for (const [index, category] of categories.entries()) {
    const added = await request.post(appOrigin + "/api" + path, {
      headers: { authorization, "If-Match": '"' + trip.version + '"' },
      data: {
        name: "Khoản chi " + category,
        amount: (index + 1) * 1000,
        category,
        date: trip.start,
        payer: trip.owner,
        people: [trip.owner],
      },
    });
    expect(added.status()).toBe(201);
    trip = (await added.json()).data;
  }

  await page.goto(path);
  const entries = page.locator(".expense-entry");
  await expect(entries).toHaveCount(categories.length);
  const legend = page.locator(".spending-legend");
  const filter = page.getByRole("combobox", {
    name: "Danh mục chi phí",
    exact: true,
  });
  const filterField = page.locator(".expense-filters");
  await expect(filterField.locator(icon("all") + " svg")).toBeVisible();

  for (const category of categories) {
    const entry = entries.filter({ hasText: "Khoản chi " + category });
    await expect(entry.locator(icon(category) + " svg")).toBeVisible();
    await expect(entry.locator(icon(category))).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    await expect(legend.locator(icon(category) + " svg")).toBeVisible();
  }
  // Each category has a distinct SVG shape, not merely a different color.
  const shapes = await legend
    .locator("svg")
    .evaluateAll((svgs) => svgs.map((svg) => svg.innerHTML));
  expect(new Set(shapes).size).toBe(categories.length);

  for (const category of categories) {
    await filter.selectOption(category);
    await expect(filterField.locator(icon(category) + " svg")).toBeVisible();
    await expect(entries).toHaveCount(1);
    await expect(entries.first()).toContainText("Khoản chi " + category);
  }
  await filter.selectOption("all");
  await expect(entries).toHaveCount(categories.length);

  // Native selectors preserve their submitted values. Change the category
  // in an actual edit, verify the icon and saved expense, then reopen it.
  await entries
    .filter({ hasText: "Khoản chi Lưu trú" })
    .getByRole("button", { name: "Sửa", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  let select = dialog.getByRole("combobox", { name: "Danh mục", exact: true });
  await expect(select).toHaveValue("Lưu trú");
  await expect(dialog.locator(icon("Lưu trú") + " svg")).toBeVisible();
  await select.selectOption("Vui chơi");
  await expect(dialog.locator(icon("Vui chơi") + " svg")).toBeVisible();
  const patched = page.waitForResponse(
    (r) =>
      r.request().method() === "PATCH" &&
      new URL(r.url()).pathname.startsWith("/api/expenses/"),
  );
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  const saved = await patched;
  expect(saved.ok()).toBe(true);
  expect(
    (await saved.json()).data.expenses.find(
      (expense: { name: string }) => expense.name === "Khoản chi Lưu trú",
    ).category,
  ).toBe("Vui chơi");
  await expect(
    entries.filter({ hasText: "Khoản chi Lưu trú" }).locator(icon("Vui chơi")),
  ).toBeVisible();

  await page.getByRole("button", { name: "Ghi khoản chi" }).click();
  dialog = page.getByRole("dialog");
  select = dialog.getByRole("combobox", { name: "Danh mục", exact: true });
  for (const category of categories) {
    await select.selectOption(category);
    await expect(dialog.locator(icon(category) + " svg")).toBeVisible();
  }
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(legend).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
});
