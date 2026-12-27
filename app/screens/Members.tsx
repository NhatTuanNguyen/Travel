import { Settings } from "lucide-react";
import { Face } from "../components/TripVisuals";
import { active } from "../lib/trips";
import { api, db } from "../lib/storage";
import type { Run, Save } from "../hooks/useTravel";
import type { Open } from "../forms/dialog";
import type { Trip } from "../model";
export function Members({
  trip: t,
  user,
  open,
  run,
  save,
}: {
  trip: Trip;
  user: string;
  open: Open;
  run: Run;
  save: Save;
}) {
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
                    location.reload();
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
      {owner && (
        <button className="light" onClick={() => open("settings")}>
          <Settings />
          Cài đặt chuyến
        </button>
      )}
    </>
  );
}
