import { useState } from "react";
import { TravelLink as Link } from "./components/TravelLink";
import {
  Search,
  Plus,
  MapPin,
  CalendarDays,
  Clock3,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Bookmark,
} from "lucide-react";
import { Trip } from "./model";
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
export function Dashboard({
  trips,
  today,
  who,
  create,
  user,
}: {
  trips: Trip[];
  today: string;
  who: string;
  create: () => void;
  user: string;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [slide, setSlide] = useState(0);
  const storage = "vivu-saved-" + user;
  const [saved, setSaved] = useState<string[]>(() => {
    try{return parseFavoriteIds(localStorage.getItem(storage));}catch{return [];}
  });
  const t = trips[slide % trips.length];
  const route = (trip: Trip) =>
    "/trips/" +
    trip.id +
    (statusOf(trip, today) === 0 ? "/today" : "/itinerary");
  const matches = trips.filter(
    (x) =>
      matchesSearch(query,x.place,x.name) &&
      (filter === "all" ||
        (filter === "saved"
          ? saved.includes(x.id)
          : filter === String(statusOf(x, today)))),
  );
  return (
    <article>
      <div className="top">
        <h1>
          Xin chào, {who} <span>👋</span>
        </h1>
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
        <button onClick={create}>
          <Plus />
          Tạo chuyến đi
        </button>
      </div>
      {t && (
        <div className="hero" style={{ backgroundImage: cover(t) }}>
          <div className="heroText">
            <span className="badge">
              <i />
              {states[statusOf(t, today)]}
            </span>
            <h2>{t.name}</h2>
            <div className="facts">
              <span>
                <MapPin />
                {t.place}
              </span>
              <span>
                <CalendarDays />
                {range(t)}
              </span>
              <span>
                <Clock3 />
                {1 + (Date.parse(t.end) - Date.parse(t.start)) / 86400000} ngày
              </span>
            </div>
            <div className="cta">
              <Link className="button" href={route(t)}>
                Xem chuyến đi <ArrowRight />
              </Link>
              <People t={t} />
            </div>
          </div>
          {trips.length > 1 && (
            <div className="switch">
              {[-1, 1].map((n) => (
                <button
                  key={n}
                  aria-label={n < 0 ? "Chuyến trước" : "Chuyến sau"}
                  onClick={() =>
                    setSlide((slide + n + trips.length) % trips.length)
                  }
                >
                  {n < 0 ? <ChevronLeft /> : <ChevronRight />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="bar listTitle">
        <h2>Chuyến đi của tôi</h2>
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
      {!matches.length && (
        <section>
          {trips.length
            ? "Không tìm thấy chuyến đi phù hợp."
            : "Tạo chuyến đi đầu tiên để bắt đầu lên lịch."}
        </section>
      )}
      <div className="cards">
        {matches.map((x) => {
          const marked = saved.includes(x.id);
          const state = statusOf(x, today);
          return (
            <div className="card" key={x.id}>
              <Link href={route(x)}>
                <div className="picture" style={{ backgroundImage: cover(x) }}>
                  <span className={"badge state" + state}>
                    <i />
                    {states[state]}
                  </span>
                </div>
                <div className="details">
                  <h3>{x.name}</h3>
                  <p>
                    <MapPin />
                    {x.place}
                  </p>
                  <p>
                    <CalendarDays />
                    {range(x)}
                  </p>
                  <div className="bar">
                    <People t={x} />
                    <ArrowRight />
                  </div>
                </div>
              </Link>
              <button
                className="save"
                aria-label={(marked ? "Bỏ lưu " : "Lưu ") + x.name}
                aria-pressed={marked}
                onClick={() => {
                  const list = marked
                    ? saved.filter((k) => k !== x.id)
                    : [...saved, x.id];
                  setSaved(list);
                  try{localStorage.setItem(storage, JSON.stringify(list));}catch{/* Keep this session usable. */}
                }}
              >
                <Bookmark fill={marked ? "currentColor" : "none"} />
              </button>
            </div>
          );
        })}
      </div>
    </article>
  );
}
