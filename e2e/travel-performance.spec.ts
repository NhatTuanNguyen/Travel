import { test, expect } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

// Runs against the old release with VIVU_REVIEW_BASELINE=1, then against the
// revised release. Request counts are the robust signal; wall-clock and JS
// transfer sizes are local fixture observations, not production timings.
test("measure dashboard and demo navigation, then trip creation", async ({
  page,
  context,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await context.route("**/*", (route) =>
    [appOrigin, mockOrigin].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  let phase = "";
  const calls: { phase: string; kind: string }[] = [];
  page.on("request", (request) => {
    if (!phase) return;
    const url = new URL(request.url());
    if (url.origin !== appOrigin) return;
    if (request.method() === "GET" && url.pathname === "/api/trips")
      calls.push({ phase, kind: "list" });
    if (request.method() === "GET" && url.pathname === "/api/demo-trip")
      calls.push({ phase, kind: "demo" });
    if (url.searchParams.has("_rsc") || request.headers()["rsc"] === "1")
      calls.push({ phase, kind: "rsc" });
  });
  await page.goto("/trips");
  await page.getByLabel("Email", { exact: true }).fill("lan@example.invalid");
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await page.getByRole("textbox", { name: /Mã gửi đến/ }).fill("123456");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  const card = page.getByRole("region", { name: "Chuyến đi mẫu" });
  await expect(
    card.getByRole("link", { name: "Xem chuyến đi mẫu" }),
  ).toBeVisible({ timeout: 45_000 });
  await page.goto("/trips"); // authenticated fresh document, same account
  await expect(
    card.getByRole("link", { name: "Xem chuyến đi mẫu" }),
  ).toBeVisible({ timeout: 45_000 });
  const scripts = await page.evaluate(() => {
    const unique = new Map(
      performance
        .getEntriesByType("resource")
        .filter((e) => new URL(e.name).pathname.endsWith(".js"))
        .map((e) => [e.name, e as PerformanceResourceTiming]),
    );
    return {
      count: unique.size,
      encodedBytes: [...unique.values()].reduce(
        (n, e) => n + e.encodedBodySize,
        0,
      ),
      decodedBytes: [...unique.values()].reduce(
        (n, e) => n + e.decodedBodySize,
        0,
      ),
    };
  });
  phase = "demo";
  const demoStart = Date.now();
  await card.getByRole("link", { name: "Xem chuyến đi mẫu" }).click();
  await expect(
    page.getByText("Chuyến đi mẫu · Chỉ xem", { exact: true }),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Điều hướng chuyến đi" });
  for (const name of [
    "Chi phí",
    "Thành viên",
    "Album",
    "Hôm nay",
    "Lịch trình",
  ]) {
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(
      page.getByRole("heading", { name, exact: true, level: 1 }),
    ).toBeVisible();
  }
  const demoMs = Date.now() - demoStart;
  phase = "";
  await page.getByRole("link", { name: "Tất cả chuyến đi" }).click();
  await expect(page.getByRole("heading", { name: /Xin chào/ })).toBeVisible();
  await page.getByRole("button", { name: "Tạo chuyến đi" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Tên chuyến đi").fill("Benchmark synthetic trip");
  await dialog.getByLabel("Điểm đến", { exact: true }).fill("Hội An");
  phase = "create";
  const createStart = Date.now();
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page).toHaveURL(/\/trips\/[a-f0-9-]+\/itinerary$/, {
    timeout: 45_000,
  });
  await expect(
    page.getByRole("heading", { name: "Lịch trình", exact: true }),
  ).toBeVisible();
  const createMs = Date.now() - createStart;
  phase = "";
  const metric = {
    demoPrivateListGets: calls.filter(
      (x) => x.phase === "demo" && x.kind === "list",
    ).length,
    demoApiGets: calls.filter((x) => x.phase === "demo" && x.kind === "demo")
      .length,
    createRsc: calls.filter((x) => x.phase === "create" && x.kind === "rsc")
      .length,
    demoMs,
    createMs,
    scripts,
  };
  console.log("TRAVEL_REVIEW_BENCH " + JSON.stringify(metric));
  if (process.env.VIVU_REVIEW_BASELINE !== "1") {
    expect(metric.demoPrivateListGets).toBe(0);
    expect(metric.createRsc).toBe(0);
  }
});
