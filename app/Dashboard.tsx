import { useState } from "react";
import { TravelLink as Link } from "./components/TravelLink";
import {
  Search,
  Plus,
  MapPin,
  CalendarDays,
  Clock3,
  ArrowRight,
  ChevronDown,
  Bookmark,
  Map,
  Plane,
  MessageSquare,
} from "lucide-react";
import type { useDemoTrip } from "./hooks/useDemoTrip";
import { DemoTripCard } from "./components/DemoTripCard";
import type { Trip } from "./model";
import { cover, People } from "./components/TripVisuals";
import { statusOf, date } from "./lib/trips";
import { parseFavoriteIds } from "./lib/local-cache";
import { matchesSearch } from "./lib/search";

function range(t: Trip) {
  if (t.start === t.end) return date(t.start);
  return (
    (t.start.slice(0, 4) === t.end.slice(0, 4)
      ? date(t.start).slice(0, 5)
      : date(t.start)) +
    " – " +
    date(t.end)
  );
}
const states = ["Đang diễn ra", "Sắp tới", "Đã kết thúc"];
function duration(t: Trip) {
  return 1 + (Date.parse(t.end) - Date.parse(t.start)) / 86400000;
}
function nextActivity(t: Trip, today: string, now: Date) {
  const time = new Date(+now + 7 * 3600000).toISOString().slice(11, 16);
  return [...t.events]
    .filter(
      (e) =>
        e.date > today || (e.date === today && (!e.time || e.time >= time)),
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.time || "99").localeCompare(b.time || "99"),
    )[0];
}
export function Dashboard({
  trips,
  today,
  now,
  who,
  create,
  user,
  live,
  demo,
}: {
  trips: Trip[];
  today: string;
  now: Date;
  who: string;
  create: () => void;
  user: string;
  live: boolean;
  demo: ReturnType<typeof useDemoTrip>;
}) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all");
  const storage = "vivu-saved-" + user;
  const [saved, setSaved] = useState<string[]>(() => {
    try {
      return parseFavoriteIds(localStorage.getItem(storage));
    } catch {
      return [];
    }
  });
  const toggleSaved = (id: string) => {
    const list = saved.includes(id)
      ? saved.filter((k) => k !== id)
      : [...saved, id];
    setSaved(list);
    try {
      localStorage.setItem(storage, JSON.stringify(list));
    } catch {
      /* The current session still works. */
    }
  };
  const route = (t: Trip) =>
    "/trips/" + t.id + (statusOf(t, today) === 0 ? "/today" : "/itinerary");
  const matches = trips.filter(
    (t) =>
      matchesSearch(query, t.place, t.name) &&
      (filter === "all" ||
        (filter === "saved"
          ? saved.includes(t.id)
          : filter === String(statusOf(t, today)))),
  );
  // Feature the first active/upcoming trip only once in its group; searching or
  // filtering returns the ordinary cards without hiding any matches.
  const featured =
    !query.trim() && filter === "all"
      ? matches.find((t) => statusOf(t, today) < 2)
      : undefined;
  const next = featured ? nextActivity(featured, today, now) : undefined;
  const saveButton = (t: Trip) => (
    <button
      className="save"
      aria-label={(saved.includes(t.id) ? "Bỏ lưu " : "Lưu ") + t.name}
      aria-pressed={saved.includes(t.id)}
      onClick={() => toggleSaved(t.id)}
    >
      <Bookmark fill={saved.includes(t.id) ? "currentColor" : "none"} />
    </button>
  );
  return (
    <article className="dashboard-page">
      <header className="dashboard-heading">
        <div>
          <span className="eyebrow">
            <Plane /> Sẵn sàng lên đường
          </span>
          <h1 title={who}>
            Xin chào, {who} <span>👋</span>
          </h1>
          <p>Lên kế hoạch, chia chi phí và lưu giữ hành trình cùng bạn bè.</p>
          {live && (
            <Link className="dashboard-feedback" href="/feedback">
              <MessageSquare size={16} aria-hidden="true" /> Góp ý cho ViVu
            </Link>
          )}
        </div>
        <button onClick={create}>
          <Plus /> Tạo chuyến đi
        </button>
      </header>
      <div className="dashboard-tools">
        <h2>
          Chuyến đi của tôi <small>{trips.length}</small>
        </h2>
        {trips.length > 0 && (
          <div className="dashboard-filters">
            <div className="search">
              <Search />
              <input
                type="search"
                aria-label="Tìm chuyến đi"
                placeholder="Tìm chuyến đi..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <label className="filter">
              <select
                aria-label="Lọc chuyến đi"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">Tất cả</option>
                {states.map((s, i) => (
                  <option key={s} value={i}>
                    {s}
                  </option>
                ))}
                <option value="saved">Đã lưu</option>
              </select>
              <ChevronDown />
            </label>
          </div>
        )}
      </div>
      {!matches.length && (
        <div className="empty-state dashboard-empty">
          <Map />
          {trips.length ? (
            <>
              <h3>Không tìm thấy chuyến đi phù hợp.</h3>
              <p>Thử đổi từ khóa hoặc bộ lọc.</p>
              <button
                className="light"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                Xóa bộ lọc
              </button>
            </>
          ) : (
            <>
              <h3>Hành trình đầu tiên đang chờ bạn</h3>
              <p>
                Tạo chuyến đi để bắt đầu lên lịch, chia chi phí và mời bạn bè.
              </p>
            </>
          )}
        </div>
      )}
      {[0, 1, 2].map((state) => {
        const group = matches.filter((t) => statusOf(t, today) === state);
        if (!group.length) return null;
        return (
          <div className="trip-group" key={state}>
            <div className="group-heading">
              <h3>
                <span className={"state-dot state-dot-" + state} />
                {states[state]}
              </h3>
              <small>{group.length} chuyến</small>
            </div>
            {featured && group.some((t) => t.id === featured.id) && (
              <div
                className="hero featured-trip"
                style={{ backgroundImage: cover(featured) }}
              >
                <div className="heroText">
                  <span className="badge">
                    <i />
                    {state === 0 ? "Đang diễn ra" : "Sắp tới"}
                  </span>
                  <h2>{featured.name}</h2>
                  <div className="facts">
                    <span>
                      <MapPin />
                      {featured.place}
                    </span>
                    <span>
                      <CalendarDays />
                      {range(featured)}
                    </span>
                    <span>
                      <Clock3 />
                      {duration(featured)} ngày
                    </span>
                  </div>
                  {next && (
                    <div className="featured-next">
                      <Clock3 />
                      <div>
                        <small>
                          Hoạt động tiếp theo ·{" "}
                          {next.date === today ? "Hôm nay" : date(next.date)}
                        </small>
                        <b>
                          {next.time ? next.time + " · " : ""}
                          {next.name}
                        </b>
                      </div>
                    </div>
                  )}
                  <div className="cta">
                    <Link className="button" href={route(featured)}>
                      Xem chuyến đi <ArrowRight />
                    </Link>
                    <People t={featured} />
                  </div>
                </div>
                {saveButton(featured)}
              </div>
            )}
            <div className="cards">
              {group
                .filter((t) => t.id !== featured?.id)
                .map((t) => (
                  <div className="card trip-card" key={t.id}>
                    <Link href={route(t)}>
                      <div
                        className="picture"
                        style={{ backgroundImage: cover(t) }}
                      >
                        <span className={"badge state" + state}>
                          <i />
                          {states[state]}
                        </span>
                      </div>
                      <div className="details">
                        <h3>{t.name}</h3>
                        <p>
                          <MapPin />
                          {t.place}
                        </p>
                        <p>
                          <CalendarDays />
                          {range(t)}
                        </p>
                        <div className="bar">
                          <People t={t} />
                          <ArrowRight />
                        </div>
                      </div>
                    </Link>
                    {saveButton(t)}
                  </div>
                ))}
            </div>
          </div>
        );
      })}
      {live && <DemoTripCard key={user} user={user} demo={demo} />}
    </article>
  );
}
