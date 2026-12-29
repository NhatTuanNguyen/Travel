import { TravelLink as Link } from "./TravelLink";
import {
  Sun,
  CalendarDays,
  Wallet,
  Users,
  Send,
  LayoutGrid,
  Camera,
  MapPin,
} from "lucide-react";
import { cover } from "./TripVisuals";
import { AccountMenu } from "./AccountMenu";
import { DEMO_TRIP_PATH } from "../lib/demo-trip/preview";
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
  accountId,
  avatar,
  logout,
  syncLabel,
}: {
  trip?: Trip;
  tab?: string;
  root: string;
  trips: Trip[];
  who: string;
  accountId: string;
  avatar?: string;
  logout?: () => void;
  syncLabel: string;
}) {
  const overview = root === "trips" && !tab;
  return (
    <aside className={"sidebar" + (trip ? " has-trip-nav" : "")}>
      <Link href="/trips" className="logo" aria-label="ViVu, trang chủ">
        <Send /> ViVu
      </Link>
      <div className="sidebar-scroll">
        <Link
          href="/trips"
          className={"overview-link" + (overview ? " active" : "")}
          aria-current={overview ? "page" : undefined}
        >
          <LayoutGrid /> Tổng quan
        </Link>
        {trip && (
          <>
            <div className="sidebar-trip-context">
              <MapPin size={14} />
              <span title={trip.name}>{trip.name}</span>
            </div>
            <nav
              aria-label="Điều hướng chuyến đi"
              className="main-nav trip-nav"
            >
              {tabs.map((v, i) => {
                const Icon = icons[i];
                const active =
                  tab === v ||
                  ((tab === "checklist" || tab === "summary") &&
                    v === "itinerary");
                return (
                  <Link
                    key={v}
                    href={
                      (root === "demo-trip"
                        ? DEMO_TRIP_PATH
                        : "/trips/" + trip.id) +
                      "/" +
                      v
                    }
                    className={active ? "active" : ""}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon />
                    <span>{labels[i]}</span>
                  </Link>
                );
              })}
            </nav>
          </>
        )}
        {trips.length > 0 && (
          <div className="quick">
            <small>Chuyến đi của tôi</small>
            {trips.slice(0, 5).map((t) => (
              <Link
                key={t.id}
                className={trip?.id === t.id ? "quick-active" : ""}
                href={"/trips/" + t.id + "/itinerary"}
                title={t.name}
              >
                <i style={{ backgroundImage: cover(t) }} />
                <span>{t.name}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
      <AccountMenu
        key={accountId + ":" + root + ":" + (tab ?? "")}
        name={who}
        accountId={accountId}
        avatar={avatar}
        root={root}
        logout={logout}
        syncLabel={syncLabel}
      />
    </aside>
  );
}
