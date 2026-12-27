import { test } from "node:test";
import assert from "node:assert/strict";
import {
  itineraryGroups,
  itineraryText,
  expensesCsv,
  exportFilename,
} from "../app/lib/trip-export.ts";
const trip = {
  id: "1",
  name: "Đà Lạt",
  place: "Đà Lạt",
  start: "2026-12-28",
  end: "2026-12-30",
  owner: "lan",
  version: 0,
  members: [
    { id: "lan", name: "Lan" },
    { id: "minh", name: "=1+1" },
  ],
  events: [
    {
      id: "a",
      name: "Later",
      date: "2026-12-29",
      time: "13:30",
      place: "Cafe",
      note: "Bring camera",
    },
    {
      id: "b",
      name: "Earlier",
      date: "2026-12-28",
      time: "09:00",
      place: "",
      note: "",
    },
    {
      id: "c",
      name: "No time",
      date: "2026-12-28",
      time: "",
      place: "",
      note: "",
    },
  ],
  expenses: [
    {
      id: "x",
      name: '=SUM(1,2),"test"',
      date: "2026-12-28",
      amount: 101,
      category: "Ăn uống",
      payer: "lan",
      people: ["minh"],
      author: "minh",
    },
  ],
  payments: [],
};
test("offline itinerary is ordered, does not mutate the trip or include money", () => {
  const groups = itineraryGroups(trip);
  assert.deepEqual(
    groups.map((g) => g.date),
    ["2026-12-28", "2026-12-29"],
  );
  assert.deepEqual(
    groups[0].events.map((e) => e.name),
    ["Earlier", "No time"],
  );
  assert.equal(trip.events[0].name, "Later");
  const text = itineraryText(trip);
  assert.match(text, /28\/12\/2026/);
  assert.match(text, /Bring camera/);
  assert.doesNotMatch(text, /SUM|101|\=1\+1/);
});
test("CSV uses Vietnamese-compatible BOM, RFC4180 quotes and formula protection", () => {
  const csv = expensesCsv(trip);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"'\=SUM\(1,2\),""test"""/);
  assert.match(csv, /"'=1\+1"/);
  assert.match(csv, /,101,/);
  const weird = {
    ...trip,
    expenses: [{ ...trip.expenses[0], amount: "=CMD()", name: " \t+SUM(1,2)" }],
  };
  assert.match(expensesCsv(weird), /"'=CMD\(\)"/);
  assert.match(expensesCsv(weird), /"' \t\+SUM/);
});
test("export filenames are safe, meaningful ASCII slugs", () => {
  assert.equal(
    exportFilename("Đà Lạt / cuối tuần?", "lich-trinh", "txt"),
    "da-lat-cuoi-tuan-lich-trinh.txt",
  );
  assert.equal(exportFilename("🌿", "chi-phi", "csv"), "vivu-trip-chi-phi.csv");
});
