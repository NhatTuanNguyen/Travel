import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  MapPin,
  Search,
  ChevronLeft,
  ChevronRight,
  Plus,
  Bookmark,
  LayoutGrid,
  Sun,
  Wallet,
  Users,
  Send,
  Clock3,
  ChevronDown,
} from "lucide-react";
import { Trip, Member } from "./model";
import { PieChart, Pie, Cell } from "recharts";

export const destinations = [
  "Đà Lạt",
  "Vũng Tàu",
  "Hội An",
  "Hạ Long",
  "Núi",
  "Biển",
];
const images = ["dalat", "beach", "hoian", "halong", "lake", "ocean"];
export function cover(t: Trip) {
  const index = destinations.findIndex((name) =>
    t.place.toLowerCase().includes(name.toLowerCase()),
  );
  const image = t.cover || images[index] || "clouds";
  return (
    "url(/" +
    (images.includes(image) || image === "clouds" ? image : "clouds") +
    ".jpg)"
  );
}
export function CoverChoice({ trip }: { trip?: Trip }) {
  return (
    <label>
      Ảnh bìa
      <select defaultValue={trip?.cover} name="cover">
        <option value="">Tự chọn theo điểm đến</option>
        {images.map((name, i) => (
          <option key={name} value={name}>
            {destinations[i]}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Face({ member }: { member: Member }) {
  const hue = (member.name.charCodeAt(0) * 37) % 360;
  return (
    <span
      className="face"
      title={member.name}
      style={{ background: "hsl(" + hue + " 75% 84%)" }}
    >
      {member.name[0]?.toUpperCase()}
    </span>
  );
}
function People({ t }: { t: Trip }) {
  const members = t.members.filter((m) => !m.removed);
  return (
    <div className="people">
      {members.slice(0, 4).map((m) => (
        <Face key={m.id} member={m} />
      ))}
      <span>
        {members.length === 1 ? "Đi một mình" : members.length + " thành viên"}
      </span>
    </div>
  );
}
const tabs = ["today", "itinerary", "expenses", "members"];
export const labels = ["Hôm nay", "Lịch trình", "Chi phí", "Thành viên"];
const icons = [Sun, CalendarDays, Wallet, Users];
const date = (s: string) => s.split("-").reverse().join("/");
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
export function Sidebar({
  trip,
  tab,
  trips,
  who,
  logout,
}: {
  trip?: Trip;
  tab?: string;
  trips: Trip[];
  who: string;
  logout?: () => void;
}) {
  return (
    <aside>
      <Link href="/trips" className="logo">
        <Send />
        ViVu
      </Link>
      <nav>
        <Link href="/trips" className={!tab ? "active" : ""}>
          <LayoutGrid />
          Tổng quan
        </Link>
        {trip &&
          tabs.map((v, i) => {
            const Icon = icons[i];
            return (
              <Link
                key={v}
                href={"/trips/" + trip.id + "/" + v}
                className={tab === v ? "active" : ""}
              >
                <Icon />
                {labels[i]}
              </Link>
            );
          })}
      </nav>
      {trips.length > 0 && (
        <div className="quick">
          <small>Chuyến đi của tôi</small>
          {trips.slice(0, 5).map((t) => (
            <Link key={t.id} href={"/trips/" + t.id + "/itinerary"}>
              <i style={{ backgroundImage: cover(t) }} />
              {t.place}
            </Link>
          ))}
        </div>
      )}
      <div className="profile">
        <Face member={{ id: who, name: who }} />
        <div>
          <b>{who}</b>
          {logout ? (
            <button onClick={logout}>Đăng xuất</button>
          ) : (
            <small>Lưu trên thiết bị</small>
          )}
        </div>
      </div>
    </aside>
  );
}
const states = ["Đang diễn ra", "Sắp tới", "Đã kết thúc"];
export const statusOf = (t: Trip, today: string) =>
  t.start > today ? 1 : t.end < today ? 2 : 0;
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
  const [saved, setSaved] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem(storage) || "[]"),
  );
  const t = trips[slide % trips.length];
  const route = (trip: Trip) =>
    "/trips/" +
    trip.id +
    (statusOf(trip, today) === 0 ? "/today" : "/itinerary");
  const matches = trips.filter(
    (x) =>
      (x.place + " " + x.name)
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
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
                  localStorage.setItem(storage, JSON.stringify(list));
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
export const categories = [
  "Ăn uống",
  "Di chuyển",
  "Lưu trú",
  "Vui chơi",
  "Khác",
];
const palette = ["#129589", "#ff845f", "#6578bf", "#efbc58", "#a4b6b3"];
export function Spending({ trip }: { trip: Trip }) {
  const data = categories
    .map((name, i) => ({
      name,
      color: palette[i],
      value: trip.expenses
        .filter((e) => (e.category || "Khác") === name)
        .reduce((sum, e) => sum + e.amount, 0),
    }))
    .filter((x) => x.value);
  const total = data.reduce((sum, x) => sum + x.value, 0);
  const fmt = (n: number) => n.toLocaleString("vi-VN") + " ₫";
  return (
    <section className="summary">
      <div>
        Tổng đã chi<h2>{fmt(total)}</h2>
        {!!trip.budget && (
          <>
            <progress value={total} max={trip.budget} />
            <p>Ngân sách {fmt(trip.budget)}</p>
          </>
        )}
      </div>
      {total > 0 && (
        <>
          <PieChart width={144} height={144}>
            <Pie
              data={data}
              dataKey="value"
              innerRadius={47}
              outerRadius={66}
              paddingAngle={2}
            >
              {data.map((d) => (
                <Cell key={d.name} fill={d.color} />
              ))}
            </Pie>
          </PieChart>
          <div>
            {data.map((d) => (
              <p key={d.name}>
                <i style={{ background: d.color }} />
                {d.name} · {fmt(d.value)}
              </p>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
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
