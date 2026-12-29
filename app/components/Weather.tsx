import { useEffect, useState } from "react";
import { Thermometer, CloudOff } from "lucide-react";
import styles from "./Weather.module.css";
import { foldVietnamese } from "../lib/search";
import {
  createWeatherClient,
  WEATHER_CACHE_MS,
  WEATHER_MAX_AGE_MS,
  isFreshWeather,
  weatherLocation,
  type WeatherReading,
} from "../lib/weather";

const weather = createWeatherClient();
type View = {
  key: string;
  attempt: number;
  reading?: WeatherReading;
  error?: boolean;
};

export function Weather({ place }: { place: string }) {
  const key = foldVietnamese(place).replace(/\s+/g, " ");
  const location = weatherLocation(key);
  const [attempt, retry] = useState(0);
  const [view, setView] = useState<View>();

  useEffect(() => {
    if (!weatherLocation(key)) return;
    let disposed = false;
    let active = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (delay = WEATHER_CACHE_MS) => {
      clearTimeout(timer);
      if (!disposed) timer = setTimeout(refresh, delay);
    };
    const refresh = () => {
      clearTimeout(timer);
      if (disposed || active || document.visibilityState === "hidden") return;
      active = true;
      // Keep a still-valid reading while updating, but never present an expired
      // observation as current when a tab resumes or its freshness limit passes.
      setView((previous) =>
        previous?.key === key &&
        previous.attempt === attempt &&
        previous.reading &&
        isFreshWeather(previous.reading, Date.now())
          ? previous
          : undefined,
      );
      const cached = weather.cached(key);
      void (cached ? Promise.resolve(cached) : weather.get(key))
        .then(
          (reading) => {
            if (disposed) return;
            setView({ key, attempt, reading });
            schedule(
              Math.max(
                1,
                Math.min(
                  WEATHER_CACHE_MS,
                  reading.observedAt + WEATHER_MAX_AGE_MS - Date.now(),
                ),
              ),
            );
          },
          () => {
            if (disposed) return;
            setView({ key, attempt, error: true });
            schedule();
          },
        )
        .finally(() => {
          active = false;
        });
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [key, attempt]);

  if (!location) return null;
  const current =
    view?.key === key && view.attempt === attempt ? view : undefined;
  const reading =
    (current?.reading && isFreshWeather(current.reading, Date.now())
      ? current.reading
      : undefined) ?? (!current?.error ? weather.cached(key) : undefined);
  if (reading) {
    const time = new Intl.DateTimeFormat("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(reading.observedAt);
    return (
      <a
        className={styles.reading}
        href="https://open-meteo.com/"
        target="_blank"
        rel="noreferrer"
        title={`Nhiệt độ hiện tại ước tính theo mô hình lúc ${time} (giờ Việt Nam), không phải dự báo ngày chuyến đi`}
      >
        <Thermometer aria-hidden="true" />
        <span className={styles.details}>
          <strong>
            {location.label} ·{" "}
            {reading.temperature.toLocaleString("vi-VN", {
              maximumFractionDigits: 1,
            })}{" "}
            °C
          </strong>
          <small>{time} · Open-Meteo · Hiện tại</small>
        </span>
      </a>
    );
  }
  if (current?.error)
    return (
      <div role="status" className={styles.status}>
        <CloudOff aria-hidden="true" />
        <small>Chưa tải được thời tiết.</small>{" "}
        <button
          type="button"
          className="light"
          onClick={() => retry((i) => i + 1)}
        >
          Thử lại
        </button>
      </div>
    );

  return (
    <div role="status" className={styles.status}>
      <Thermometer aria-hidden="true" />
      <small>Đang cập nhật thời tiết…</small>
    </div>
  );
}
