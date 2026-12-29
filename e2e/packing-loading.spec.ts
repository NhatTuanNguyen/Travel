import { expect, test } from "@playwright/test";

const appOrigin = "http://127.0.0.1:" + (process.env.VIVU_E2E_APP_PORT ?? 3041);
const mockOrigin =
  "http://127.0.0.1:" + (process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);

test("checklist load failure is not an empty list; retry preserves confirmed items", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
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
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Tên chuyến đi").fill("Checklist retry test");
  await dialog.getByLabel("Điểm đến", { exact: true }).fill("Đà Lạt");
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page).toHaveURL(/\/itinerary$/);

  let failList = true;
  let hangList = false;
  let malformedList = false;
  let loseWriteResponse = false;
  let loseBeforeCommit = false;
  let holdWrite = false;
  let releaseWrite: (() => void) | undefined;
  let releaseList: (() => void) | undefined;
  let writes = 0;
  await page.route(mockOrigin + "/rest/v1/rpc/packing*", async (route) => {
    const body = route.request().postDataJSON();
    if (body?.p_op === "list" && failList) {
      return route.fulfill({
        status: 400,
        headers: { "access-control-allow-origin": appOrigin },
        contentType: "application/json",
        body: JSON.stringify({ code: "fixture_error", message: "Fixture unavailable" }),
      });
    }
    if (body?.p_op === "list" && hangList) {
      await new Promise<void>((resolve) => { releaseList = resolve; });
      return route.abort().catch(() => {});
    }
    if (body?.p_op === "list" && malformedList)
      return route.fulfill({ headers: { "access-control-allow-origin": appOrigin }, json: { unexpected: true } });
    if (body?.p_op && body.p_op !== "list") {
      writes++;
      if (holdWrite) await new Promise<void>((resolve) => { releaseWrite = resolve; });
      if (loseBeforeCommit) return route.fulfill({
        status: 504,
        headers: { "access-control-allow-origin": appOrigin },
        json: { code: "fixture_timeout", message: "Lost before commit" },
      });
      if (loseWriteResponse) {
        // Commit the mutation to the synthetic DB, but simulate losing the response.
        const committed = await route.fetch();
        expect(committed.ok()).toBe(true);
        return route.fulfill({
          status: 504,
          headers: { "access-control-allow-origin": appOrigin },
          json: { code: "fixture_timeout", message: "Fixture lost response" },
        });
      }
    }
    return route.continue();
  });

  await page.getByRole("link", { name: "Chuẩn bị hành lý" }).click();
  const packing = page.locator(".packing-panel");
  const retry = packing.getByRole("button", { name: "Thử tải lại" });
  await expect(packing.getByRole("alert")).toContainText("Không thể tải checklist.");
  await expect(packing.getByText("Thêm mẫu gợi ý hoặc tạo danh sách của riêng bạn.")).toHaveCount(0);
  await expect(packing.getByRole("progressbar")).toHaveCount(0);
  await expect(packing.getByRole("button", { name: "Thêm gợi ý theo điểm đến" })).toHaveCount(0);
  await expect(packing.getByLabel("Tên món đồ")).toHaveCount(0);
  expect(writes).toBe(0);

  failList = false;
  hangList = true;
  await retry.click();
  await expect(packing.getByRole("alert")).toContainText("Tải checklist quá lâu.", { timeout: 20_000 });
  expect(releaseList).toBeDefined();
  releaseList?.();
  hangList = false;
  malformedList = true;
  await retry.click();
  await expect(packing.getByRole("alert")).toContainText("Dữ liệu checklist không hợp lệ.");
  await expect(packing.getByRole("progressbar")).toHaveCount(0);
  malformedList = false;
  await retry.click();
  await expect(packing.getByText("Thêm mẫu gợi ý hoặc tạo danh sách của riêng bạn.")).toBeVisible();
  await packing.getByLabel("Tên món đồ").fill("Kính râm riêng");
  holdWrite = true;
  try {
    await packing.getByRole("button", { name: "Thêm", exact: true }).click();
    await expect.poll(() => Boolean(releaseWrite)).toBe(true);
    await expect(packing.getByLabel("Tên món đồ")).toBeDisabled();
    await expect(packing.getByRole("combobox", { name: "Nhóm", exact: true })).toBeDisabled();
    await expect(packing.getByLabel("Tên món đồ")).toHaveValue("Kính râm riêng");
  } finally {
    holdWrite = false;
    releaseWrite?.();
  }
  const item = packing.getByRole("checkbox", { name: "Kính râm riêng" });
  await expect(item).toBeVisible();
  await expect(packing.getByLabel("Tên món đồ")).toBeEnabled();
  await expect(packing.getByLabel("Tên món đồ")).toHaveValue("");
  // Controlled checkbox commits state only after the RPC resolves.
  await item.click();
  await expect(item).toBeChecked();
  await expect(packing.getByText("1/1 mục đã chuẩn bị")).toBeVisible();

  // A later failed background refresh must preserve the last confirmed list.
  failList = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(packing.getByRole("alert")).toContainText("Danh sách đã tải trước đó vẫn được giữ lại.");
  await expect(item).toBeChecked();
  await expect(packing.getByText("1/1 mục đã chuẩn bị")).toBeVisible();
  failList = false;
  await retry.click();
  await expect(packing.getByRole("alert")).toHaveCount(0);
  await expect(item).toBeChecked();

  // A response lost after commit must not trigger a second write.
  loseWriteResponse = true;
  const writesBefore = writes;
  await packing.getByLabel("Tên món đồ").fill("Áo khoác đã lưu");
  await packing.getByRole("button", { name: "Thêm", exact: true }).click();
  await expect(packing.getByRole("alert")).toContainText("Checklist có thể đã được lưu.");
  await expect(packing.getByRole("button", { name: "Thêm", exact: true })).toBeDisabled();
  await expect(item).toBeDisabled();
  expect(writes).toBe(writesBefore + 1);
  loseWriteResponse = false;
  await retry.click();
  await expect(packing.getByRole("checkbox", { name: "Áo khoác đã lưu" })).toBeVisible();
  await expect(packing.getByRole("button", { name: "Thêm", exact: true })).toBeEnabled();
  await expect(packing.getByRole("alert")).toHaveCount(0);
  expect(writes).toBe(writesBefore + 1);
  await expect(packing.getByLabel("Tên món đồ")).toHaveValue("");

  // When nothing was committed, reconciliation must not discard the draft.
  loseBeforeCommit = true;
  await packing.getByLabel("Tên món đồ").fill("Bình nước chưa lưu");
  await packing.getByRole("button", { name: "Thêm", exact: true }).click();
  await expect(packing.getByRole("alert")).toContainText("Checklist có thể đã được lưu.");
  loseBeforeCommit = false;
  await retry.click();
  await expect(packing.getByRole("alert")).toHaveCount(0);
  await expect(packing.getByLabel("Tên món đồ")).toHaveValue("Bình nước chưa lưu");
  await expect(packing.getByRole("checkbox", { name: "Bình nước chưa lưu" })).toHaveCount(0);
});
