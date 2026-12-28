import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyPacking,
  packingSuggestions,
  parsePacking,
} from "../app/lib/packing/model.ts";
test("destination packing suggestions are specific without duplicating the essentials", () => {
  const beach = packingSuggestions("Vũng Tàu"),
    mountain = packingSuggestions("Đà Lạt");
  assert.ok(beach.some((i) => i.label === "Đồ bơi"));
  assert.ok(mountain.some((i) => i.label === "Áo khoác"));
  assert.equal(beach.filter((i) => i.label === "CCCD / hộ chiếu").length, 1);
});
test("personal demo checklist supports idempotent add, toggle, remove, reset", () => {
  const draft = { id: "1", label: " Áo khoác ", category: "clothing" };
  let list = applyPacking([], { op: "add", items: [draft] });
  assert.equal(list[0].label, "Áo khoác");
  list = applyPacking(list, {
    op: "add",
    items: [{ ...draft, id: "2", label: "áo khoác" }],
  });
  assert.equal(list.length, 1);
  list = applyPacking(list, { op: "toggle", id: "1", done: true });
  assert.equal(list[0].done, true);
  list = applyPacking(list, { op: "reset" });
  assert.equal(list[0].done, false);
  assert.deepEqual(applyPacking(list, { op: "remove", id: "1" }), []);
  assert.deepEqual(parsePacking([null, {}, ...list]), list);
  assert.throws(() =>
    applyPacking([], { op: "add", items: [{ ...draft, label: "" }] }),
  );
});
