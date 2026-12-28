import { test } from "node:test";
import assert from "node:assert/strict";
import { foldVietnamese, matchesSearch } from "../app/lib/search.ts";
test("Vietnamese search accepts accents, unaccented Đ/đ and multiple terms", () => {
  assert.equal(foldVietnamese("  Đà Lạt  "), "da lat");
  assert.ok(matchesSearch("da lat", "Đà Lạt cùng hội bạn"));
  assert.ok(matchesSearch("minh an uong", "Ăn uống", "Minh"));
  assert.ok(matchesSearch(" HỘI AN ", "Hội An"));
  assert.ok(!matchesSearch("ha noi", "Hội An"));
  assert.ok(matchesSearch("", "anything"));
});
