import { test } from "node:test";
import assert from "node:assert/strict";
import { previewTrip } from "../app/lib/demo-trip/preview.ts";
import { memberFinances } from "../app/model.ts";

test("demo preview maps relative dates and retains fictional split/payment data without a real trip ID", () => {
  const record = {
    enabled: true,
    version: 3,
    template: {
      name: "Đà Lạt",
      place: "Đà Lạt",
      budget: 100,
      members: [
        { id: "m1", name: "Lan" },
        { id: "m2", name: "An" },
      ],
      events: [
        {
          id: "e1",
          day: 2,
          name: "Café",
          place: "",
          placeName: "",
          note: "",
          time: "08:00",
        },
      ],
      expenses: [
        {
          id: "e2",
          day: 4,
          name: "Taxi",
          amount: 80,
          payer: "m1",
          people: ["m1", "m2"],
          shares: [20, 60],
          category: "Di chuyển",
        },
      ],
      payments: [{ from: "m2", to: "m1", amount: 10 }],
    },
  };
  const before = JSON.stringify(record);
  const preview = previewTrip(record, "2026-12-30");
  assert.equal(preview.id, "demo-preview-dalat");
  assert.equal(preview.owner, "m1");
  assert.equal(preview.end, "2027-01-02");
  assert.equal(preview.events[0].date, "2026-12-31");
  assert.equal(preview.expenses[0].date, "2027-01-02");
  assert.equal(preview.expenses[0].author, "m1");
  assert.deepEqual(
    memberFinances(preview).map((m) => m.net),
    [50n, -50n],
  );
  assert.equal(JSON.stringify(record), before);
});
