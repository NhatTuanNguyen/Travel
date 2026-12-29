import { test, expect } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

test("weather validates provider data, retries errors and reuses fresh location cache", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 839 });
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  const locations: string[] = [];
  let hoiAnRequests = 0;
  await context.route("https://api.open-meteo.com/**", async (route) => {
    locations.push(
      new URL(route.request().url()).searchParams.get("latitude") ?? "",
    );
    const hoiAn = locations.at(-1) === "15.88";
    if (hoiAn) hoiAnRequests++;
    await route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*" },
      json: {
        latitude: Number(
          new URL(route.request().url()).searchParams.get("latitude"),
        ),
        longitude: Number(
          new URL(route.request().url()).searchParams.get("longitude"),
        ),
        current: {
          temperature_2m:
            locations.length === 1 || (hoiAn && hoiAnRequests === 2)
              ? "invalid"
              : 23.5,
          time:
            Math.floor(Date.now() / 1000) -
            (hoiAn && hoiAnRequests === 1 ? 3590 : 0),
        },
        current_units: { temperature_2m: "°C" },
      },
    });
  });
  await page.goto("/trips");
  await page.getByLabel("Email", { exact: true }).fill("lan@example.invalid");
  await page
    .getByRole("button", { name: "Gửi mã đăng nhập", exact: true })
    .click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  async function create(name: string, place: string) {
    await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Tên chuyến đi" }).fill(name);
    await dialog.getByLabel("Điểm đến", { exact: true }).fill(place);
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page).toHaveURL(/\/itinerary$/);
    await page.getByRole("link", { name: "Hôm nay", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Hôm nay", exact: true }),
    ).toBeVisible();
  }
  await create("Weather regression", "Da Lat");
  await expect(page.getByText("Chưa tải được thời tiết.")).toBeVisible();
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(
    page.getByRole("link", { name: /Đà Lạt · 23,5 °C.*Open-Meteo/ }),
  ).toBeVisible();
  expect(locations).toEqual(["11.94", "11.94"]);
  await page.getByRole("link", { name: "Lịch trình", exact: true }).click();
  await page.getByRole("link", { name: "Hôm nay", exact: true }).click();
  await expect(
    page.getByRole("link", { name: /Đà Lạt · 23,5 °C.*Open-Meteo/ }),
  ).toBeVisible();
  expect(locations).toEqual(["11.94", "11.94"]);
  await page
    .getByRole("link", { name: "Tất cả chuyến đi", exact: true })
    .click();
  await create("No weather support", "Nơi chưa hỗ trợ");
  await expect(page.getByRole("link", { name: /Open-Meteo/ })).toHaveCount(0);
  expect(locations).toEqual(["11.94", "11.94"]);

  await page
    .getByRole("link", { name: "Tất cả chuyến đi", exact: true })
    .click();
  await create("Weather expires while open", "Hội An");
  const currentWeather = page.getByRole("link", {
    name: /Hội An · 23,5 °C.*Open-Meteo/,
  });
  await expect(currentWeather).toBeVisible();
  // At the source timestamp's freshness deadline, refresh even if the
  // regular 10-minute cache TTL hasn’t expired. Do not keep displaying old data.
  await expect(page.getByText("Chưa tải được thời tiết.")).toBeVisible({
    timeout: 15_000,
  });
  await expect(currentWeather).toHaveCount(0);
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(currentWeather).toBeVisible();
  expect(hoiAnRequests).toBe(3);
});
