import { test, expect } from "@playwright/test";
const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

test("day map previews the selected venue and safely opens links in both schedule tabs", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 839 });
  const requests: string[] = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if ([appOrigin, mockOrigin].includes(url.origin)) return route.continue();
    if (
      url.origin === "https://www.openstreetmap.org" &&
      url.pathname === "/export/embed.html"
    ) {
      requests.push(url.href);
      // Browser integration test uses a deterministic map provider fixture,
      // not Google or OSM's real network.
      return route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<p>Map preview fixture</p>",
      });
    }
    return route.abort();
  });
  await page.goto("/trips");
  await page.getByLabel("Email", { exact: true }).fill("an@example.invalid");
  await page
    .getByRole("button", { name: "Gửi mã đăng nhập", exact: true })
    .click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const create = page.getByRole("dialog");
  await create.getByLabel("Tên chuyến đi").fill("Bản đồ theo ngày");
  await create.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  const start = await create
    .getByLabel("Ngày đi", { exact: true })
    .inputValue();
  const tomorrow = new Date(Date.parse(start) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  await create.getByLabel("Ngày về", { exact: true }).fill(tomorrow);
  await create.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page).toHaveURL(/\/itinerary$/);

  const map = page.getByRole("region", { name: "Bản đồ trong ngày" });
  const select = map.getByLabel("Địa điểm trên bản đồ");
  const frame = map.locator('iframe[title="Bản đồ điểm đến"]');
  const direct = map.getByRole("link", { name: "Mở bản đồ", exact: true });
  const show = map.getByRole("button", {
    name: "Hiển thị bản đồ",
    exact: true,
  });
  const hide = map.getByRole("button", { name: "Ẩn bản đồ", exact: true });
  await expect(select.locator("option")).toHaveCount(1);
  await expect(map.getByText(/Chưa có hoạt động có địa điểm/)).toBeVisible();
  await expect(direct).toHaveAttribute("href", /%C4%90%C3%A0%20L%E1%BA%A1t$/);
  await expect(hide).toBeVisible();
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  await expect(frame).toHaveAttribute(
    "src",
    /^https:\/\/www\.openstreetmap\.org\/export\/embed.html\?/,
  );
  expect(
    new URL((await frame.getAttribute("src"))!).searchParams.has("marker"),
  ).toBe(false);
  await expect(
    map.getByRole("link", { name: "© OpenStreetMap contributors" }),
  ).toBeVisible();
  await expect(
    page
      .frameLocator('iframe[title="Bản đồ điểm đến"]')
      .getByText("Map preview fixture"),
  ).toBeVisible();
  expect(requests).toHaveLength(1);
  await hide.click();
  await expect(frame).toHaveCount(0);
  await expect(show).toHaveAttribute("aria-expanded", "false");

  async function add(
    name: string,
    time: string,
    placeName: string,
    address: string,
  ) {
    await page.getByRole("button", { name: "Thêm hoạt động" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Tên hoạt động").fill(name);
    await dialog.getByLabel("Giờ", { exact: true }).fill(time);
    await dialog.getByLabel("Tên địa điểm").fill(placeName);
    await dialog.getByLabel("Địa chỉ hoặc link bản đồ").fill(address);
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(
      page.locator(".timeline section").getByText(time + " · " + name),
    ).toBeVisible();
  }

  await add("Cà phê sáng", "08:00", "Túi Mơ To", "31 Sào Nam");
  await add("Chợ", "08:30", "Chợ Đà Lạt", "Nguyễn Thị Minh Khai");
  await add("Hồ Xuân Hương", "09:00", "", "11.94, 108.44");
  await add("Điểm hẹn", "11:00", "", "https://maps.app.goo.gl/Test123");
  await add("Nghỉ ngơi", "12:00", "", "");
  await expect(select.locator("option")).toHaveCount(5);
  await expect(select.locator("option:checked")).toHaveText(
    "08:00 · Cà phê sáng",
  );
  const search = "Túi Mơ To, 31 Sào Nam, Đà Lạt";
  await expect(direct).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(search),
  );
  await expect(frame).toHaveCount(0);
  expect(requests).toHaveLength(1);
  await show.click();
  await expect(frame).toHaveAttribute(
    "src",
    /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?/,
  );
  await expect(
    page
      .frameLocator('iframe[title="Bản đồ điểm đến"]')
      .getByText("Map preview fixture"),
  ).toBeVisible();
  const areaUrl = await frame.getAttribute("src");
  const requestsBeforeTextSelect = requests.length;
  await expect(map.getByText(/chưa xác định chính xác địa điểm/)).toBeVisible();
  expect(new URL(areaUrl!).searchParams.has("marker")).toBe(false);
  await select.selectOption({ label: "08:30 · Chợ" });
  await expect(frame).toHaveAttribute("src", areaUrl!);
  await expect(direct).toHaveAttribute(
    "href",
    /Nguy%E1%BB%85n%20Th%E1%BB%8B%20Minh%20Khai/,
  );
  expect(requests.length).toBe(requestsBeforeTextSelect);
  await select.selectOption({ label: "09:00 · Hồ Xuân Hương" });
  await expect(frame).toHaveAttribute("src", /marker=11.94%2C108.44$/);
  await select.selectOption({ label: "11:00 · Điểm hẹn" });
  await expect(frame).toHaveCount(0);
  await expect(show).toHaveCount(0);
  await expect(direct).toHaveAttribute(
    "href",
    "https://maps.app.goo.gl/Test123",
  );
  await expect(
    map.getByText(/Link này chỉ hỗ trợ mở bản đồ bên ngoài/),
  ).toBeVisible();

  await page.getByRole("button", { name: /Ngày 2/ }).click();
  await expect(select.locator("option")).toHaveCount(1);
  await expect(frame).toHaveAttribute(
    "src",
    /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?/,
  );
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  await expect(select.locator("option:checked")).toHaveText(
    "Điểm đến của chuyến đi · Đà Lạt",
  );
  await page.getByRole("link", { name: "Hôm nay", exact: true }).click();
  await expect(select.locator("option")).toHaveCount(5);
  await select.selectOption({ label: "08:00 · Cà phê sáng" });
  await expect(direct).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(search),
  );
  await expect(frame).toHaveAttribute(
    "src",
    /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?/,
  );
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  await expect(map).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(376);
});
