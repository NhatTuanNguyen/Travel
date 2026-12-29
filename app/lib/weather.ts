// Open-Meteo current conditions are modeled estimates, not an on-site sensor.
export const WEATHER_CACHE_MS = 10 * 60 * 1000;
export const WEATHER_MAX_AGE_MS = 60 * 60 * 1000;
const WEATHER_FUTURE_TOLERANCE_MS = 15 * 60 * 1000;
const normalizeKey = (key: string) => key.trim().replace(/\s+/g, " ");
const locations = new Map([
  ["da lat", { label: "Đà Lạt", lat: 11.94, lon: 108.44 }],
  ["vung tau", { label: "Vũng Tàu", lat: 10.35, lon: 107.08 }],
  ["hoi an", { label: "Hội An", lat: 15.88, lon: 108.33 }],
  ["ha long", { label: "Hạ Long", lat: 20.95, lon: 107.07 }],
]);

export type WeatherReading = {
  temperature: number;
  observedAt: number;
};
export function weatherLocation(normalizedPlace: string) {
  // Match exact supported destinations only, never guess a place from a substring.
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

export function readWeather(value: unknown, now: number): WeatherReading {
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
  return { temperature, observedAt: time * 1000 };
}

export function createWeatherClient(
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
) {
  const cache = new Map<
    string,
    { reading: WeatherReading; fetchedAt: number }
  >();
  const pending = new Map<string, Promise<WeatherReading>>();

  function cached(key: string) {
    const previous = cache.get(normalizeKey(key));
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
    key = normalizeKey(key);
    const location = weatherLocation(key);
    if (!location)
      return Promise.reject(new Error("Chưa hỗ trợ điểm đến này."));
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
    const timeout = setTimeout(() => controller.abort(), 8000);
    const request = Promise.resolve()
      .then(() =>
        fetcher(url, {
          signal: controller.signal,
          credentials: "omit",
          cache: "no-store",
          referrerPolicy: "no-referrer",
        }),
      )
      .then(async (response) => {
        if (!response.ok) throw new Error("Không thể tải thời tiết.");
        const body = await response.json();
        const fetchedAt = now();
        const reading = readWeather(body, fetchedAt);
        cache.set(key, { reading, fetchedAt });
        return reading;
      })
      .finally(() => {
        clearTimeout(timeout);
        pending.delete(key);
      });
    pending.set(key, request);
    return request;
  }
  return { cached, get };
}
