// Open-Meteo current conditions are modeled estimates, not an on-site sensor.
export const WEATHER_CACHE_MS = 10 * 60 * 1000;
export const WEATHER_MAX_AGE_MS = 60 * 60 * 1000;
const WEATHER_FUTURE_TOLERANCE_MS = 15 * 60 * 1000;
const normalizeKey = (key: string) => key.trim().replace(/\s+/g, " ");
type CityLocation = { key: string; label: string; lat: number; lon: number };
const locations = new Map<string, CityLocation>();
// Approximate city centers, not venue pins. Additional city centers verified
// via Open-Meteo / GeoNames, country VN (source IDs in docs/maps-weather-vi.md).
const entries: [string, string, number, number, ...string[]][] = [
  [
    "da lat",
    "Đà Lạt",
    11.94,
    108.44,
    "tp da lat",
    "tp. da lat",
    "thanh pho da lat",
  ],
  ["vung tau", "Vũng Tàu", 10.35, 107.08, "tp vung tau"],
  ["hoi an", "Hội An", 15.88, 108.33, "pho co hoi an"],
  ["ha long", "Hạ Long", 20.95, 107.07, "tp ha long"],
  ["ha noi", "Hà Nội", 21.02, 105.84, "thanh pho ha noi", "tp ha noi"],
  [
    "ho chi minh",
    "TP. Hồ Chí Minh",
    10.82,
    106.63,
    "thanh pho ho chi minh",
    "tp ho chi minh",
    "tp. ho chi minh",
    "tp.hcm",
    "tp hcm",
    "hcm",
    "sai gon",
  ],
  ["da nang", "Đà Nẵng", 16.07, 108.22, "thanh pho da nang", "tp da nang"],
  ["nha trang", "Nha Trang", 12.25, 109.19, "tp nha trang"],
  ["hue", "Huế", 16.46, 107.6, "thanh pho hue", "tp hue"],
  ["can tho", "Cần Thơ", 10.04, 105.79, "thanh pho can tho", "tp can tho"],
  ["sa pa", "Sa Pa", 22.34, 103.84, "sapa", "thi xa sa pa"],
  ["quy nhon", "Quy Nhơn", 13.78, 109.22, "tp quy nhon"],
  ["phan thiet", "Phan Thiết", 10.93, 108.1, "tp phan thiet"],
  ["ha giang", "Hà Giang", 22.82, 104.98, "tp ha giang"],
];
for (const [key, label, lat, lon, ...aliases] of entries) {
  const location = { key, label, lat, lon };
  for (const alias of [key, ...aliases]) locations.set(alias, location);
}

export type WeatherReading = {
  temperature: number;
  observedAt: number;
};
export function weatherLocation(normalizedPlace: string) {
  // Match explicit city names and aliases only, never arbitrary substrings.
  return locations.get(normalizeKey(normalizedPlace));
}

export function isFreshWeather(reading: WeatherReading, now: number) {
  const age = now - reading.observedAt;
  return age >= -WEATHER_FUTURE_TOLERANCE_MS && age < WEATHER_MAX_AGE_MS;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function readWeather(
  value: unknown,
  now: number,
  expected?: { lat: number; lon: number },
): WeatherReading {
  const data = record(value),
    current = record(data?.current),
    units = record(data?.current_units);
  const temperature = current?.temperature_2m,
    time = current?.time;
  if (
    data?.error ||
    units?.temperature_2m !== "°C" ||
    typeof temperature !== "number" ||
    !Number.isFinite(temperature) ||
    temperature < -90 ||
    temperature > 65 ||
    typeof time !== "number" ||
    !Number.isFinite(time) ||
    time <= 0 ||
    !isFreshWeather({ temperature, observedAt: time * 1000 }, now)
  )
    throw new Error("Dữ liệu thời tiết không hợp lệ hoặc đã cũ.");
  if (expected) {
    const lat = data?.latitude,
      lon = data?.longitude;
    // The provider returns the model grid cell center, not the exact
    // requested point. Allow a conservative ~55 km tolerance in Vietnam.
    if (
      typeof lat !== "number" ||
      typeof lon !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180 ||
      Math.hypot(
        lat - expected.lat,
        (lon - expected.lon) * Math.cos((expected.lat * Math.PI) / 180),
      ) > 0.5
    )
      throw new Error("Dữ liệu thời tiết không đúng khu vực.");
  }
  return { temperature, observedAt: time * 1000 };
}

export function createWeatherClient(
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
  timeoutMs = 8000,
) {
  const cache = new Map<
    string,
    { reading: WeatherReading; fetchedAt: number }
  >();
  const pending = new Map<string, Promise<WeatherReading>>();

  function cached(key: string) {
    const location = weatherLocation(key);
    const previous = location && cache.get(location.key);
    const timestamp = now();
    if (
      previous &&
      timestamp >= previous.fetchedAt &&
      timestamp - previous.fetchedAt < WEATHER_CACHE_MS &&
      isFreshWeather(previous.reading, timestamp)
    )
      return previous.reading;
  }

  function get(key: string): Promise<WeatherReading> {
    const location = weatherLocation(key);
    if (!location)
      return Promise.reject(new Error("Chưa hỗ trợ điểm đến này."));
    // Aliases share one canonical cache and in-flight request.
    key = location.key;
    const stored = cached(key);
    if (stored) return Promise.resolve(stored);
    const active = pending.get(key);
    if (active) return active;
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
      latitude: String(location.lat),
      longitude: String(location.lon),
      current: "temperature_2m",
      temperature_unit: "celsius",
      timeformat: "unixtime",
    }).toString();

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("Không thể tải thời tiết kịp thời."));
        controller.abort();
      }, timeoutMs);
    });
    // Even if a browser/proxy leaves the body pending after abort, release
    // the UI, evict the pending request and allow retry. A late result never
    // updates the cache because only the winning race can commit.
    const work = Promise.resolve().then(async () => {
      const response = await fetcher(url, {
        signal: controller.signal,
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw new Error("Không thể tải thời tiết.");
      const body = await response.json();
      const fetchedAt = now();
      const reading = readWeather(body, fetchedAt, location);
      return { reading, fetchedAt };
    });
    const request = Promise.race([work, deadline])
      .then((result) => {
        cache.set(key, result);
        return result.reading;
      })
      .finally(() => {
        clearTimeout(timer);
        pending.delete(key);
      });
    pending.set(key, request);
    return request;
  }
  return { cached, get };
}
