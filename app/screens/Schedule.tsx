import { useEffect, useRef } from "react";
import { Navigation, CalendarDays, Clock3 } from "lucide-react";
import { Weather } from "../components/Weather";
import { ActivityLocation } from "../components/ActivityLocation";
import { activityMapUrl } from "../lib/activity-location.mjs";
import { MapPreview } from "../components/MapPreview";
import { cover } from "../components/TripVisuals";
import { statusOf, date } from "../lib/trips";
import { day, Trip, Activity } from "../model";
import type { Run, Save } from "../hooks/useTravel";
import type { Open } from "../forms/dialog";
type Props = {
  trip: Trip;
  readOnly?: boolean;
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
  readOnly = false,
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
  const dayList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tab !== "itinerary") return;
    const list = dayList.current;
    const selected = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!list || !selected) return;
    const outer = list.getBoundingClientRect(),
      inner = selected.getBoundingClientRect();
    if (inner.left < outer.left || inner.right > outer.right) {
      list.scrollLeft +=
        inner.left - outer.left - (outer.width - inner.width) / 2;
    }
  }, [tab, current, t.id]);

  const direction = (e: Activity) => {
    const href = activityMapUrl(e, t.place);
    return (
      href && (
        <a
          className="button"
          target="_blank"
          rel="noopener noreferrer"
          href={href}
        >
          <Navigation />
          Chỉ đường
        </a>
      )
    );
  };

  return (
    <>
      {tab === "itinerary" && (
        <div
          ref={dayList}
          className="days"
          role="group"
          aria-label="Chọn ngày lịch trình"
        >
          {Array.from(
            {
              length: 1 + (Date.parse(t.end) - Date.parse(t.start)) / 86400000,
            },
            (_, i) => {
              const d = day(i, new Date(t.start));
              return (
                <button
                  key={d}
                  className={"day-chip" + (d === current ? " selected" : "")}
                  aria-pressed={d === current}
                  aria-current={d === today ? "date" : undefined}
                  onClick={() => pick(d)}
                  onDragOver={readOnly ? undefined : (e) => e.preventDefault()}
                  onDrop={(event) => {
                    if (readOnly) return;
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
                  <small>Ngày {i + 1}</small>
                  <strong>{date(d).slice(0, 5)}</strong>
                </button>
              );
            },
          )}
        </div>
      )}
      {tab === "today" && (
        <>
          <div className="today-date">
            <span>
              <CalendarDays /> {date(today)}
            </span>
            {!readOnly && <Weather key={t.place} place={t.place} />}
          </div>
          {next ? (
            <section
              className="highlight"
              style={{ backgroundImage: cover(t) }}
            >
              <b>Tiếp theo · {next.time}</b>
              <h2>{next.name}</h2>
              <ActivityLocation activity={next} />
              {next.note && <p>{next.note}</p>}
              {direction(next)}
            </section>
          ) : events.length || status !== 0 ? (
            <div className="empty-state today-empty">
              <Clock3 />{" "}
              <p>
                {status === 1
                  ? "Chuyến đi chưa bắt đầu"
                  : status === 2
                    ? "Chuyến đi đã kết thúc"
                    : "Đã hết lịch có giờ hôm nay"}
              </p>
            </div>
          ) : null}
        </>
      )}
      <div className="plan">
        <div className="timeline">
          {!events.length && (
            <div className="empty-state timeline-empty">
              <CalendarDays />
              <h3>Chưa có hoạt động trong ngày.</h3>
              <p>
                {!readOnly && (tab === "itinerary" || status === 0)
                  ? "Bấm Thêm hoạt động để bắt đầu lên lịch cho ngày này."
                  : "Mở Lịch trình để xem kế hoạch các ngày trong chuyến đi."}
              </p>
            </div>
          )}
          {events.map((e) => (
            <section
              key={e.id}
              draggable={!readOnly && tab === "itinerary"}
              onDragStart={(event) =>
                event.dataTransfer.setData("text/plain", e.id)
              }
            >
              <div className="bar">
                <strong>
                  {e.time || "Chưa chốt giờ"} · {e.name}
                </strong>
                {!readOnly && (
                  <button
                    className="light"
                    onClick={() => open("editActivity", e.id)}
                  >
                    Sửa
                  </button>
                )}
              </div>
              <ActivityLocation activity={e} />
              {e.note && <p>{e.note}</p>}
              {direction(e)}
            </section>
          ))}
        </div>
        <MapPreview
          key={`${t.id}:${tab}:${dateShown}`}
          place={t.place}
          events={events}
          preferredActivityId={tab === "today" ? next?.id : undefined}
        />
      </div>
    </>
  );
}
