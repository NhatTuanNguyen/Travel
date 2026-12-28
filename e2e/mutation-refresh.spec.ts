import { expect, test, type Page } from "@playwright/test";
const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
const isList = (response: import("@playwright/test").Response) =>
  response.request().method() === "GET" &&
  new URL(response.url()).pathname === "/api/trips";
async function fillActivity(page: Page, name: string, time: string) {
  await page.getByRole("button", { name: "Thêm hoạt động" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Tên hoạt động").fill(name);
  await dialog.getByLabel("Giờ", { exact: true }).fill(time);
  await dialog.getByLabel("Tên địa điểm").fill("Quán thử nghiệm");
  await dialog.getByLabel("Địa chỉ hoặc link bản đồ").fill("31 Sào Nam");
  await dialog.getByLabel("Ghi chú").fill("Dữ liệu kiểm thử");
  return dialog;
}
test("add activity with all fields after a same-version full refresh while the form is open", async ({
  page,
  context,
}) => {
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
  const create = page.getByRole("dialog");
  await create.getByLabel("Tên chuyến đi").fill("Mutation refresh regression");
  await create.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  await create.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page).toHaveURL(/\/itinerary$/);
  const tripUrl = page.url(),
    tripId = tripUrl.split("/").at(-2)!;
  // Block full-list refreshes until the second dialog owns the REST-write
  // snapshot. The actual fixture's PGlite JSONB round trip will reorder keys.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/trips", async (route) => {
    if (route.request().method() === "GET") await gate;
    await route.continue();
  });
  try {
    const first = await fillActivity(page, "Hoạt động trước", "09:00");
    if (process.env.VIVU_ACTIVITY_FORM_SCREENSHOT)
      await page.screenshot({
        path: process.env.VIVU_ACTIVITY_FORM_SCREENSHOT,
      });
    const post = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === "/api/trips/" + tripId + "/activities",
    );
    await first.getByRole("button", { name: "Lưu", exact: true }).click();
    const written = await (await post).json();
    await expect(page.getByText("09:00 · Hoạt động trước")).toBeVisible();

    const second = await fillActivity(page, "Cafe sáng", "10:00");
    const full = page.waitForResponse(isList);
    release();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    const refreshed = await (await full).json();
    const same = refreshed.data.find((t: { id: string }) => t.id === tripId);
    expect(same.version).toBe(written.data.version);
    expect(same.events[0]).toEqual(written.data.events[0]);
    // The test proves that PGlite does not retain object insertion order.
    expect(JSON.stringify(same.events[0])).not.toBe(
      JSON.stringify(written.data.events[0]),
    );
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    const add = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === "/api/trips/" + tripId + "/activities",
    );
    await second.getByRole("button", { name: "Lưu", exact: true }).click();
    expect((await add).status()).toBe(201);
    await expect(page.getByText("10:00 · Cafe sáng")).toBeVisible();
    await expect(page.getByText("09:00 · Hoạt động trước")).toBeVisible();
    await expect(
      page.getByText("Vui lòng chỉnh sửa từng mục một."),
    ).toHaveCount(0);
  } finally {
    release();
  }
  await page.reload();
  await expect(page.getByText("09:00 · Hoạt động trước")).toBeVisible();
  await expect(page.getByText("10:00 · Cafe sáng")).toBeVisible();
  const activity = page
    .locator(".timeline section")
    .filter({ hasText: "10:00 · Cafe sáng" });
  await expect(
    activity.getByText("Quán thử nghiệm", { exact: true }),
  ).toBeVisible();
  await expect(activity.getByText("31 Sào Nam", { exact: true })).toBeVisible();
  await expect(
    activity.getByRole("link", { name: "Chỉ đường" }),
  ).toHaveAttribute(
    "href",
    /Qu%C3%A1n%20th%E1%BB%AD%20nghi%E1%BB%87m%2C%2031%20S%C3%A0o%20Nam/,
  );
  await activity.getByRole("button", { name: "Sửa" }).click();
  let edit = page.getByRole("dialog");
  await expect(edit.getByLabel("Tên địa điểm")).toHaveValue("Quán thử nghiệm");
  await expect(edit.getByLabel("Địa chỉ hoặc link bản đồ")).toHaveValue(
    "31 Sào Nam",
  );
  await edit.getByLabel("Tên địa điểm").fill("Túi Mơ To");
  await edit
    .getByLabel("Địa chỉ hoặc link bản đồ")
    .fill("https://maps.app.goo.gl/Test123");
  await edit.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(activity.getByText("Túi Mơ To", { exact: true })).toBeVisible();
  await expect(
    activity.getByRole("link", { name: "Chỉ đường" }),
  ).toHaveAttribute("href", "https://maps.app.goo.gl/Test123");
  await page.reload();
  await expect(activity.getByText("Túi Mơ To", { exact: true })).toBeVisible();
  await activity.getByRole("button", { name: "Sửa" }).click();
  edit = page.getByRole("dialog");
  await edit.getByLabel("Tên địa điểm").fill("");
  await edit
    .getByLabel("Địa chỉ hoặc link bản đồ")
    .fill("https://example.invalid/not-maps");
  await edit.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(
    activity.getByText("https://example.invalid/not-maps", { exact: true }),
  ).toBeVisible();
  await expect(activity.getByRole("link", { name: "Chỉ đường" })).toHaveCount(
    0,
  );
  await expect(activity.getByText("Túi Mơ To", { exact: true })).toHaveCount(0);
});
