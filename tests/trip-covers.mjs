import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("all static trip covers have smaller WebP variants and preserve legacy URLs", async () => {
  const covers = ["dalat", "beach", "hoian", "halong", "lake", "ocean", "clouds"];
  let original = 0, optimized = 0;
  for (const cover of covers) {
    const jpg = await readFile(new URL("../public/" + cover + ".jpg", import.meta.url));
    const webp = await readFile(new URL("../public/" + cover + ".webp", import.meta.url));
    assert.equal(webp.toString("ascii", 0, 4), "RIFF");
    assert.equal(webp.toString("ascii", 8, 12), "WEBP");
    assert.ok(webp.length < jpg.length, cover);
    original += jpg.length;
    optimized += webp.length;
  }
  assert.ok(optimized / original < 0.6, "aggregate cover image payload");
});
