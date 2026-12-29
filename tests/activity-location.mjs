import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activityLocation,
  activityMapUrl,
  activityMapTarget,
  mapEmbedUrl,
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

test("day map uses real activity searches and exact valid explicit coordinates", () => {
  const venue = activityMapTarget(
    { placeName: "Túi Mơ To", place: "31 Sào Nam" },
    tripPlace,
  );
  assert.equal(venue.query, "Túi Mơ To, 31 Sào Nam, Đà Lạt");
  const city = activityMapTarget({ place: "Đà Lạt" });
  assert.equal(city.query, "Đà Lạt");
  assert.equal(new URL(city.href).searchParams.get("query"), "Đà Lạt");
  for (const place of [
    "11.94, 108.44",
    "https://maps.google.com/?q=11.94%2C108.44",
    "https://www.google.com/maps/search/?api=1&query=11.94%2C108.44",
    "https://maps.apple.com/?ll=11.94,108.44",
    "https://www.openstreetmap.org/?mlat=11.94&mlon=108.44",
  ]) {
    const target = activityMapTarget(
      { placeName: "Tên quán", place },
      tripPlace,
    );
    assert.equal(target.query, "11.94,108.44", place);
    const embed = new URL(mapEmbedUrl(target.query));
    assert.equal(embed.origin, "https://www.openstreetmap.org");
    assert.equal(embed.searchParams.get("marker"), target.query);
    const [west, south, east, north] = embed.searchParams
      .get("bbox")
      .split(",")
      .map(Number);
    assert.ok(west < 108.44 && east > 108.44 && south < 11.94 && north > 11.94);
  }
  assert.equal(
    activityMapTarget(
      {
        place: "https://www.google.com/maps/place/Qu%C3%A1n+C%C3%A0+Ph%C3%AA/",
      },
      tripPlace,
    ).query,
    "Quán Cà Phê",
  );
  assert.equal(activityMapTarget({ place: "91,181" }, tripPlace), null);
  assert.equal(
    activityMapTarget({ place: "https://maps.google.com/?q=91,181" }, tripPlace)
      .query,
    null,
  );
  assert.equal(
    activityMapTarget(
      { place: "https://www.google.com/maps/@11.94,108.44,12z" },
      tripPlace,
    ).query,
    null,
  );
});

test("map embeds use a known city area only without a fake venue marker", () => {
  const city = new URL(mapEmbedUrl("Đà Lạt", { lat: 11.94, lon: 108.44 }));
  assert.equal(city.origin, "https://www.openstreetmap.org");
  assert.equal(city.searchParams.has("marker"), false);
  // No unsupported Google text embed; use the known city area without pins.
  const area = { lat: 11.94, lon: 108.44 };
  const previews = [
    "Túi Mơ To, Đà Lạt",
    "Chợ Đà Lạt",
    "Quảng trường Lâm Viên",
  ].map((query) => mapEmbedUrl(query, area));
  assert.equal(
    new Set(previews).size,
    1,
    "same city map reused across venue selections",
  );
  assert.equal(previews[0], city.href);
  assert.equal(mapEmbedUrl("Túi Mơ To, Đà Lạt"), null);
  assert.equal(mapEmbedUrl("90,180", area), null);
});

test("short or opaque provider links remain usable without misleading map preview", () => {
  const href = "https://maps.app.goo.gl/Test123";
  assert.deepEqual(activityMapTarget({ place: href }, tripPlace), {
    href,
    query: null,
    approximate: false,
  });
  assert.deepEqual(
    activityMapTarget({ placeName: "Tên quán", place: href }, tripPlace),
    {
      href,
      query: "Tên quán, Đà Lạt",
      approximate: true,
    },
  );
  assert.equal(
    activityMapTarget(
      { place: "https://www.openstreetmap.org/node/123" },
      tripPlace,
    ).query,
    null,
  );
  assert.equal(
    activityMapTarget({ place: "https://example.invalid/foo" }, tripPlace),
    null,
  );
  assert.equal(activityMapTarget({ place: "" }, tripPlace), null);
  assert.equal(
    activityMapTarget({ place: "Tên quán" }, "https://example.invalid/foo")
      .query,
    "Tên quán",
  );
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
