import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activityLocation,
  activityMapUrl,
  ACTIVITY_PLACE_NAME_MAX,
} from "../app/lib/activity-location.mjs";
import { withActivity } from "../app/lib/editTrip.ts";
import { parseSavedTrips } from "../app/lib/local-cache.ts";
import { itineraryText } from "../app/lib/trip-export.ts";
import { samples } from "../app/model.ts";

const tripPlace = "Đà Lạt";
function query(activity) {
  return new URL(activityMapUrl(activity, tripPlace)).searchParams.get("query");
}

test("venue and address are separate, and old location-only records work", () => {
  assert.deepEqual(activityLocation({ place: "Quán cũ" }), {
    name: "",
    place: "Quán cũ",
  });
  assert.deepEqual(
    activityLocation({ placeName: "Túi Mơ To", place: " 31 Sào Nam " }),
    {
      name: "Túi Mơ To",
      place: "31 Sào Nam",
    },
  );
  assert.deepEqual(activityLocation({ placeName: "Quán", place: " Quán " }), {
    name: "Quán",
    place: "",
  });
  assert.equal(query({ place: "Quán cũ" }), "Quán cũ, Đà Lạt");
  assert.equal(
    query({ placeName: "Túi Mơ To", place: "31 Sào Nam" }),
    "Túi Mơ To, 31 Sào Nam, Đà Lạt",
  );
  assert.equal(query({ placeName: "Túi Mơ To" }), "Túi Mơ To, Đà Lạt");
  assert.equal(activityMapUrl({ place: "" }, tripPlace), null);
});

test("only explicit HTTPS map hosts and routes open as directions", () => {
  const known = [
    "https://www.google.com/maps/search/?api=1&query=Da+Lat",
    "https://maps.google.com/?q=Da+Lat",
    "https://maps.app.goo.gl/Abc123",
    "https://goo.gl/maps/Abc123",
    "https://maps.apple.com/?q=Da+Lat",
    "https://www.openstreetmap.org/node/123",
  ];
  for (const url of known)
    assert.equal(activityMapUrl({ place: url }, tripPlace), url);
  const unsafe = [
    "https://evil.example.com/phish",
    "https://google.com.evil.example.com/maps",
    "https://www.google.com@evil.example.com/maps",
    "https://user:pw@maps.google.com/maps",
    "https://www.google.com/url?q=https://evil.example.com",
    "https://maps.google.com/url?q=https://evil.example.com",
    "https://maps.app.goo.gl/misleading/path",
    "https://maps.google.com:123/maps",
    "http://maps.google.com/maps",
    "javascript:alert(1)",
  ];
  for (const place of unsafe) {
    assert.equal(activityMapUrl({ place }, tripPlace), null, place);
    assert.equal(query({ placeName: "Túi Mơ To", place }), "Túi Mơ To, Đà Lạt");
    assert.equal(activityLocation({ place }).place, place);
  }
});

test("activity form preserves existing data, accepts and clears optional venue", () => {
  const trip = samples()[0];
  const old = trip.events[0];
  const form = new FormData();
  for (const k of ["name", "date", "time", "place", "note"])
    form.set(k, old[k]);
  // A blank form on a legacy event does not add a useless key or replace place.
  form.set("placeName", "");
  let updated = withActivity(trip, form, old.id);
  assert.deepEqual(
    updated.events.find((e) => e.id === old.id),
    old,
  );
  form.set("placeName", " Túi Mơ To ");
  updated = withActivity(trip, form, old.id);
  assert.equal(
    updated.events.find((e) => e.id === old.id).placeName,
    "Túi Mơ To",
  );
  assert.equal(updated.events.find((e) => e.id === old.id).place, old.place);
  // A legacy form without the new field cannot erase a previous name.
  form.delete("placeName");
  updated = withActivity(updated, form, old.id);
  assert.equal(
    updated.events.find((e) => e.id === old.id).placeName,
    "Túi Mơ To",
  );
  form.set("placeName", "");
  updated = withActivity(updated, form, old.id);
  assert.equal(updated.events.find((e) => e.id === old.id).placeName, "");
  form.set("placeName", "A".repeat(ACTIVITY_PLACE_NAME_MAX + 1));
  assert.throws(() => withActivity(updated, form, old.id), /Tên địa điểm/);
});

test("demo cache and offline export keep both venue and address", () => {
  const trip = samples()[0];
  const first = trip.events[0];
  first.placeName = "Túi Mơ To";
  first.place = "31 Sào Nam";
  assert.deepEqual(parseSavedTrips(JSON.stringify([trip])), [trip]);
  const txt = itineraryText(trip);
  assert.match(txt, /Tên địa điểm: Túi Mơ To/);
  assert.match(txt, /Địa chỉ \/ bản đồ: 31 Sào Nam/);
  const legacy = trip.events[1];
  assert.match(txt, new RegExp("Địa điểm: " + legacy.place));
  first.placeName = { nested: true };
  assert.equal(parseSavedTrips(JSON.stringify([trip])), null);
});
