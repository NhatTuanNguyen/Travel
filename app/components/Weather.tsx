import { useEffect, useState } from "react";
import { foldVietnamese } from "../lib/search";
import {
  createWeatherClient,
  WEATHER_CACHE_MS,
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
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      void weather.get(key).then(
        (reading) => {
          if (!disposed) setView({ key, attempt, reading });
        },
        () => {
          if (!disposed) setView({ key, attempt, error: true });
        },
      );
    };
    refresh();
    const timer = setInterval(refresh, WEATHER_CACHE_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [key, attempt]);

  if (!location) return null;
  const current =
    view?.key === key && view.attempt === attempt ? view : undefined;
  const reading =
    current?.reading ?? (!current?.error ? weather.cached(key) : undefined);
  if (reading) {
    const time = new Intl.DateTimeFormat("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(reading.observedAt);
    return (
      <a
        href="https://open-meteo.com/"
        target="_blank"
        rel="noreferrer"
        title={`Nhiệt độ ước tính theo mô hình lúc ${time} (giờ Việt Nam)`}
      >
        {location.label} ·{" "}
        {reading.temperature.toLocaleString("vi-VN", {
          maximumFractionDigits: 1,
        })}{" "}
        °C · {time} · Open-Meteo
      </a>
    );
  }
  if (current?.error)
    return (
      <div role="status" className="flex flex-wrap items-center gap-2">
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

  return <small role="status">Đang cập nhật thời tiết…</small>;
}
