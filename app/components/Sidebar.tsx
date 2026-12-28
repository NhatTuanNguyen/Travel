import { TravelLink as Link } from "./TravelLink";
import {
  Sun,
  CalendarDays,
  Wallet,
  Users,
  Send,
  LayoutGrid,
  Camera,
  Settings,
  LogOut,
} from "lucide-react";
import { cover, Face } from "./TripVisuals";
import type { Trip } from "../model";
export const tabs = ["today", "itinerary", "expenses", "members", "album"];
export const labels = [
  "Hôm nay",
  "Lịch trình",
  "Chi phí",
  "Thành viên",
  "Album",
];
const icons = [Sun, CalendarDays, Wallet, Users, Camera];

export function Sidebar({
  trip,
  tab,
  root,
  trips,
  who,
  avatar,
  logout,
}: {
  trip?: Trip;
  tab?: string;
  root: string;
  trips: Trip[];
  who: string;
  avatar?: string;
  logout?: () => void;
}) {
  const overview = root === "trips" && !tab;
  return (
    <aside className="sidebar">
      <Link href="/trips" className="logo" aria-label="ViVu, trang chủ">
        <Send />
        ViVu
      </Link>
      <nav aria-label="Điều hướng chính" className="main-nav">
        <Link
          href="/trips"
          className={overview ? "active" : ""}
          aria-current={overview ? "page" : undefined}
        >
          <LayoutGrid />
          <span>Tổng quan</span>
        </Link>
        {trip &&
          tabs.map((v, i) => {
            const Icon = icons[i];
            const active =
              tab === v ||
              ((tab === "checklist" || tab === "summary") && v === "itinerary");
            return (
              <Link
                key={v}
                href={"/trips/" + trip.id + "/" + v}
                className={active ? "active" : ""}
                aria-current={active ? "page" : undefined}
              >
                <Icon />
                <span>{labels[i]}</span>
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
        {avatar ? (
          <span className="face" aria-label="Avatar">
            {avatar}
          </span>
        ) : (
          <Face member={{ id: who, name: who }} />
        )}
        <div className="profile-details">
          {logout ? (
            <Link href="/profile" className="profile-name" title={who}>
              <b>{who}</b>
            </Link>
          ) : (
            <b className="profile-name" title={who}>
              {who}
            </b>
          )}
          <div className="profile-actions">
            <Link
              href="/settings"
              aria-label="Cài đặt"
              aria-current={root === "settings" ? "page" : undefined}
            >
              <Settings />
              <span>Cài đặt</span>
            </Link>
            {logout ? (
              <button type="button" onClick={logout} aria-label="Đăng xuất">
                <LogOut />
                <span>Đăng xuất</span>
              </button>
            ) : (
              <small>Lưu trên thiết bị</small>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
