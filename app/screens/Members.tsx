import { Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { Face } from "../components/TripVisuals";
import { active } from "../lib/trips";
import { api, db, deleteTrip, leaveTrip } from "../lib/storage";
import type { Run, Save } from "../hooks/useTravel";
import type { Open } from "../forms/dialog";
import type { Trip } from "../model";
export function Members({
  trip: t,
  user,
  open,
  run,
  save,
  forgetTrip,
}: {
  trip: Trip;
  user: string;
  open: Open;
  run: Run;
  save: Save;
  forgetTrip: (id: string) => void;
}) {
  const router = useRouter();
  const owner = t.owner === user;
  return (
    <>
      {active(t).map((m) => (
        <section key={m.id} className="bar member">
          <Face member={m} />
          <b>
            {m.name}
            {m.id === user ? " (bạn)" : ""}
          </b>
          {m.id === t.owner ? "Chủ chuyến" : "Thành viên"}
          {owner && m.id !== user && (
            <button
              className="light"
              onClick={() =>
                confirm("Gỡ " + m.name + " và thu hồi link mời?") &&
                run(async () => {
                  if (db) {
                    await api("remove", { id: t.id, member: m.id });
                    // run() refreshes the confirmed membership without remounting the page.
                  } else
                    await save({
                      ...t,
                      members: t.members.map((x) =>
                        x.id === m.id ? { ...x, removed: true } : x,
                      ),
                    });
                })
              }
            >
              Gỡ
            </button>
          )}
        </section>
      ))}
      {!owner && db && <button className="light" onClick={() => {
        if(!confirm("Rời chuyến đi? Lịch sử chi phí của bạn vẫn được giữ lại."))return;
        void run(async()=>{await leaveTrip(t);forgetTrip(t.id);router.replace("/trips");router.refresh();});
      }}>Rời chuyến đi</button>}
      {owner && (
        <>
          <button className="light" onClick={() => open("settings")}>
            <Settings />
            Cài đặt chuyến
          </button>
          {db && <button className="light" onClick={() => {
            if(!confirm("Xóa vĩnh viễn chuyến đi, lịch và chi phí của tất cả thành viên?"))return;
            void run(async()=>{await deleteTrip(t);forgetTrip(t.id);router.replace("/trips");router.refresh();});
          }}>Xóa chuyến đi</button>}
        </>
      )}
    </>
  );
}
