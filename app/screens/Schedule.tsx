import { Navigation, Plus } from "lucide-react";
import { Weather } from "../components/Weather";
import { cover } from "../components/TripVisuals";
import { statusOf, date } from "../lib/trips";
import { day, Trip, Activity } from "../model";
import type { Run, Save } from "../hooks/useTravel";
import type { Open } from "../forms/dialog";
type Props = {
  trip: Trip;
  tab: string;
  current: string;
  today: string;
  now: Date;
  pick: (date: string) => void;
  run: Run;
  save: Save;
  open: Open;
};
export function Schedule({
  trip: t,
  tab,
  current,
  today,
  now,
  pick,
  run,
  save,
  open,
}: Props) {
  const dateShown = tab === "today" ? today : current;
  const events =
    t?.events
      .filter((e) => e.date === dateShown)
      .sort((a, b) => (a.time || "99").localeCompare(b.time || "99")) || [];
  const next = events.find(
    (e) => e.time >= new Date(+now + 25200000).toISOString().slice(11, 16),
  );
  const status = statusOf(t, today);
  const addActivity = (
    <button onClick={() => open("addActivity")}>
      <Plus />
      Thêm hoạt động
    </button>
  );
  const direction = (e: Activity) =>
    e.place && (
      <a
        className="button"
        target="_blank"
        rel="noreferrer"
        href={
          /^https:\/\//i.test(e.place)
            ? e.place
            : "https://www.google.com/maps/search/?api=1&query=" +
              encodeURIComponent(e.place + ", " + t?.place)
        }
      >
        <Navigation />
        Chỉ đường
      </a>
    );

  return (
    <>
      {tab === "itinerary" && (
        <div className="days">
          {Array.from(
            {
              length: 1 + (Date.parse(t.end) - Date.parse(t.start)) / 86400000,
            },
            (_, i) => {
              const d = day(i, new Date(t.start));
              return (
                <button
                  key={d}
                  className={d === current ? "" : "light"}
                  onClick={() => pick(d)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const moved = event.dataTransfer.getData("text/plain");
                    if (!events.some((x) => x.id === moved) || d === current)
                      return;
                    run(async () => {
                      await save({
                        ...t,
                        events: t.events.map((x) =>
                          x.id === moved ? { ...x, date: d } : x,
                        ),
                      });
                      pick(d);
                    });
                  }}
                >
                  Ngày {i + 1} · {date(d).slice(0, 5)}
                </button>
              );
            },
          )}
        </div>
      )}
      {tab === "today" && (
        <>
          <div className="bar">
            <p>{date(today)}</p>
            <Weather key={t.place} place={t.place} />
          </div>
          {next ? (
            <section
              className="highlight"
              style={{ backgroundImage: cover(t) }}
            >
              <b>Tiếp theo · {next.time}</b>
              <h2>{next.name}</h2>
              <p>
                {next.place} {next.note}
              </p>
              {direction(next)}
            </section>
          ) : (
            <p>
              {status === 1
                ? "Chuyến đi chưa bắt đầu"
                : status === 2
                  ? "Chuyến đi đã kết thúc"
                  : "Đã hết lịch có giờ hôm nay"}
            </p>
          )}
          {status === 0 && addActivity}
        </>
      )}
      <div className="plan">
        <div className="timeline">
          {!events.length && <p>Chưa có hoạt động trong ngày.</p>}
          {events.map((e) => (
            <section
              key={e.id}
              draggable={tab === "itinerary"}
              onDragStart={(event) =>
                event.dataTransfer.setData("text/plain", e.id)
              }
            >
              <div className="bar">
                <strong>
                  {e.time || "Chưa chốt giờ"} · {e.name}
                </strong>
                <button
                  className="light"
                  onClick={() => open("editActivity", e.id)}
                >
                  Sửa
                </button>
              </div>
              <p>{e.place}</p>
              {e.note && <p>{e.note}</p>}
              {direction(e)}
            </section>
          ))}
        </div>
        <div className="map">
          <h3>{t.place}</h3>
          <iframe
            title="Bản đồ điểm đến"
            loading="lazy"
            src={
              "https://maps.google.com/maps?output=embed&q=" +
              encodeURIComponent(t.place)
            }
          />
        </div>
      </div>
    </>
  );
}
