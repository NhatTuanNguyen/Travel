import Link from "next/link";
import {
  Sun,
  CalendarDays,
  Wallet,
  Users,
  Send,
  LayoutGrid,
  Camera,
} from "lucide-react";
import { cover, Face } from "./TripVisuals";
import type { Trip } from "../model";
export const tabs = ["today", "itinerary", "expenses", "members", "album"];
export const labels = ["Hôm nay", "Lịch trình", "Chi phí", "Thành viên", "Album"];
const icons = [Sun, CalendarDays, Wallet, Users, Camera];

export function Sidebar({
  trip,
  tab,
  trips,
  who,
  avatar,
  logout,
}: {
  trip?: Trip;
  tab?: string;
  trips: Trip[];
  who: string;
  avatar?: string;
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
                className={tab === v || ((tab==="checklist"||tab==="summary")&&v==="itinerary") ? "active" : ""}
                aria-current={tab === v || ((tab==="checklist"||tab==="summary")&&v==="itinerary") ? "page" : undefined}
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
        {avatar ? <span className="face" aria-label="Avatar">{avatar}</span> : <Face member={{ id: who, name: who }} />}
        <div>
          {logout ? <Link href="/profile"><b>{who}</b></Link> : <b>{who}</b>}
          {logout ? (
            <><Link href="/settings">Cài đặt</Link><button onClick={logout}>Đăng xuất</button></>
          ) : (
            <><small>Lưu trên thiết bị</small><Link href="/settings">Cài đặt</Link></>
          )}
        </div>
      </div>
    </aside>
  );
}
