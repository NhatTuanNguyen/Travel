import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createWeatherClient,
  weatherLocation,
  readWeather,
  WEATHER_CACHE_MS,
} from "../app/lib/weather.ts";
import { foldVietnamese } from "../app/lib/search.ts";

const now = Date.parse("2026-12-28T11:00:00Z");
const data = (
  temperature = 23.1,
  time = now / 1000,
  lat = 11.94,
  lon = 108.44,
) => ({
  latitude: lat,
  longitude: lon,
  current: { temperature_2m: temperature, time },
  current_units: { temperature_2m: "°C" },
});
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status });

test("supported places match accents/case but not ambiguous strings or object properties", () => {
  assert.equal(weatherLocation(foldVietnamese("  ĐÀ LẠT  ")).label, "Đà Lạt");
  assert.equal(weatherLocation(foldVietnamese("Vung Tau")).label, "Vũng Tàu");
  assert.equal(weatherLocation(foldVietnamese("Nha Trang")).label, "Nha Trang");
  assert.equal(
    weatherLocation(foldVietnamese("TP.HCM")).label,
    "TP. Hồ Chí Minh",
  );
  assert.equal(weatherLocation(foldVietnamese("Sapa")).key, "sa pa");
  assert.equal(
    weatherLocation(foldVietnamese("Thành phố Đà Lạt")).key,
    "da lat",
  );
  for (const key of [
    "toString",
    "constructor",
    "__proto__",
    "nha trang hoặc da nang",
    "da lat va hoi an",
  ])
    assert.equal(weatherLocation(key), undefined);
});
test("weather response checks units, age and numerical values including zero", () => {
  assert.equal(readWeather(data(0), now).temperature, 0);
  assert.throws(() => readWeather(data("25"), now));
  assert.throws(() => readWeather(data(null), now));
  assert.throws(() =>
    readWeather({ ...data(), current_units: { temperature_2m: "°F" } }, now),
  );
  assert.throws(() => readWeather(data(20, now / 1000 - 3601), now));
  assert.throws(() => readWeather(data(20, now / 1000 + 901), now));
  assert.throws(() => readWeather(data(Infinity), now));
  assert.throws(() =>
    readWeather({ error: true, reason: "quota exceeded" }, now),
  );
});
test("concurrent requests and tab revisits share a time-bounded per-destination cache", async () => {
  let clock = now,
    calls = [];
  const client = createWeatherClient(
    async (url) => {
      calls.push(url);
      return json(
        data(
          url.searchParams.get("latitude") === "11.94" ? 20 : 31,
          clock / 1000,
          Number(url.searchParams.get("latitude")),
          Number(url.searchParams.get("longitude")),
        ),
      );
    },
    () => clock,
  );
  const a = client.get("da lat"),
    b = client.get("tp da lat");
  assert.equal(a, b);
  assert.equal((await a).temperature, 20);
  assert.equal((await client.get("thanh pho da lat")).temperature, 20);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get("timeformat"), "unixtime");
  assert.equal(calls[0].searchParams.get("temperature_unit"), "celsius");
  assert.equal((await client.get("vung tau")).temperature, 31);
  assert.equal(client.cached("da lat").temperature, 20);
  clock += WEATHER_CACHE_MS;
  assert.equal(client.cached("da lat"), undefined);
  await client.get("da lat");
  assert.equal(calls.length, 3);
});
test("HTTP/data failures are not cached and a later request can recover", async () => {
  let calls = 0;
  const client = createWeatherClient(
    async () => {
      calls++;
      return calls === 1
        ? json(data(23, now / 1000, 15.88, 108.33), 429)
        : calls === 2
          ? json(data("error", now / 1000, 15.88, 108.33))
          : json(data(27, now / 1000, 15.88, 108.33));
    },
    () => now,
  );
  await assert.rejects(client.get("hoi an"));
  await assert.rejects(client.get("hoi an"));
  assert.equal(client.cached("hoi an"), undefined);
  assert.equal((await client.get("hoi an")).temperature, 27);
  assert.equal(calls, 3);
});

test("cached observations expire by source timestamp even inside request TTL", async () => {
  let clock = now,
    calls = 0;
  const client = createWeatherClient(
    async (_, options) => {
      assert.equal(options.credentials, "omit");
      assert.equal(options.cache, "no-store");
      assert.equal(options.referrerPolicy, "no-referrer");
      calls++;
      return json(data(25, calls === 1 ? now / 1000 - 3500 : clock / 1000));
    },
    () => clock,
  );
  const a = client.get("da  lat"),
    b = client.get(" da lat ");
  assert.equal(a, b);
  await a;
  clock += 100_000;
  assert.equal(client.cached("da lat"), undefined);
  assert.equal((await client.get("da lat")).observedAt, clock);
  assert.equal(calls, 2);
  clock -= 1;
  assert.equal(
    client.cached("da lat"),
    undefined,
    "clock rollback invalidates the cache",
  );
});

test("wrong/missing location cannot masquerade as current weather", async () => {
  const expected = { lat: 11.94, lon: 108.44 };
  assert.equal(
    readWeather(data(22, now / 1000, 11.99, 108.45), now, expected).temperature,
    22,
  );
  assert.throws(
    () => readWeather(data(22, now / 1000, 21.02, 105.84), now, expected),
    /không đúng khu vực/,
  );
  assert.throws(
    () => readWeather({ ...data(), latitude: undefined }, now, expected),
    /không đúng khu vực/,
  );
  let calls = 0;
  const client = createWeatherClient(
    async () => {
      calls++;
      return json(calls === 1 ? data(26, now / 1000, 21.02, 105.84) : data(22));
    },
    () => now,
  );
  await assert.rejects(client.get("da lat"), /không đúng khu vực/);
  assert.equal(client.cached("da lat"), undefined);
  assert.equal((await client.get("da lat")).temperature, 22);
});

test("deadline releases a hung body, aliases deduplicate, late result cannot overwrite retry", async () => {
  let resolveHung,
    calls = 0,
    firstSignal;
  const stillPending = new Promise((resolve) => {
    resolveHung = resolve;
  });
  const client = createWeatherClient(
    async (_, options) => {
      calls++;
      if (calls === 1) {
        firstSignal = options.signal;
        return stillPending;
      }
      return json(data(27));
    },
    () => now,
    25,
  );
  const original = client.get("da lat");
  assert.equal(client.get("tp da lat"), original);
  await assert.rejects(original, /kịp thời/);
  assert.equal(firstSignal.aborted, true);
  assert.equal((await client.get("da lat")).temperature, 27);
  resolveHung(json(data(19)));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(client.cached("da lat").temperature, 27);
  assert.equal(calls, 2);
});
