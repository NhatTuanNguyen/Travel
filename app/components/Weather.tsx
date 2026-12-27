import { useState, useEffect } from "react";
const coords: Record<string, number[]> = {
  "Đà Lạt": [11.94, 108.44],
  "Vũng Tàu": [10.35, 107.08],
  "Hội An": [15.88, 108.33],
  "Hạ Long": [20.95, 107.07],
};
export function Weather({ place }: { place: string }) {
  const [temp, setTemp] = useState<number>();
  useEffect(() => {
    const location = coords[place];
    if (!location) return;
    const controller = new AbortController();
    fetch(
      "https://api.open-meteo.com/v1/forecast?latitude=" +
        location[0] +
        "&longitude=" +
        location[1] +
        "&current=temperature_2m",
      { signal: controller.signal },
    )
      .then((r) => r.json())
      .then((data) => setTemp(data.current?.temperature_2m))
      .catch(() => {});
    return () => controller.abort();
  }, [place]);
  return temp === undefined ? null : (
    <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
      {place} · {temp} °C · Open-Meteo
    </a>
  );
}
