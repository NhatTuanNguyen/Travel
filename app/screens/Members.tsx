import { useState } from "react";
import {
  Settings,
  Trash2,
  LogOut,
  UserMinus,
  Users,
  UserPlus,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Face } from "../components/TripVisuals";
import { active } from "../lib/trips";
import {
  api,
  db,
  deleteTrip,
  leaveTrip,
  addGuestMembers,
} from "../lib/storage";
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
  busy,
  readOnly = false,
}: {
  trip: Trip;
  user: string;
  open: Open;
  run: Run;
  save: Save;
  forgetTrip: (id: string) => void;
  busy: boolean;
  readOnly?: boolean;
}) {
  const router = useRouter(),
    owner = !readOnly && t.owner === user,
    members = active(t);
  const [guestName, setGuestName] = useState("");
  return (
    <div className="members-page">
      <div className="screen-group">
        <h2>
          <Users /> {members.length} thành viên
        </h2>
        {owner && (
          <form
            className="guest-members-fields"
            onSubmit={(e) => {
              e.preventDefault();
              const name = guestName.trim();
              if (!name) return;
              void run(async () => {
                if (db) await addGuestMembers(t, [name], user);
                else
                  await save({
                    ...t,
                    members: [
                      ...t.members,
                      { id: "guest_" + crypto.randomUUID(), name },
                    ],
                  });
                setGuestName("");
              });
            }}
          >
            <label>
              Thêm thành viên chưa có tài khoản
              <input
                value={guestName}
                maxLength={60}
                required
                disabled={busy || t.members.length >= 200}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Tên người tham gia"
              />
            </label>
            <button
              disabled={busy || !guestName.trim() || t.members.length >= 200}
            >
              <UserPlus /> Thêm thành viên
            </button>
            <small>Người này có thể được liên kết sau qua lời mời.</small>
          </form>
        )}
        <div className="member-list">
          {members.map((m) => (
            <section className="member-row" key={m.id}>
              <Face member={m} />
              <div className="member-identity">
                <b>
                  {m.name}
                  {m.id === user ? " (bạn)" : ""}
                </b>
                <span
                  className={
                    "role-pill" + (m.id === t.owner ? " role-owner" : "")
                  }
                >
                  {m.id === t.owner
                    ? "Chủ chuyến"
                    : m.id.startsWith("guest_")
                      ? "Chưa liên kết tài khoản"
                      : "Thành viên"}
                </span>
              </div>
              {owner && m.id !== user && (
                <button
                  disabled={busy}
                  className="light compact-action"
                  onClick={() =>
                    confirm("Gỡ " + m.name + " và thu hồi link mời?") &&
                    run(async () => {
                      if (db)
                        await api("remove", { id: t.id, member: m.id }, user);
                      else
                        await save({
                          ...t,
                          members: t.members.map((x) =>
                            x.id === m.id ? { ...x, removed: true } : x,
                          ),
                        });
                    })
                  }
                >
                  <UserMinus /> Gỡ
                </button>
              )}
            </section>
          ))}
        </div>
      </div>
      {owner && (
        <section className="settings-card">
          <div>
            <h3>Quản lý chuyến đi</h3>
            <p>Thay đổi thông tin, ngày đi và ngân sách.</p>
          </div>
          <button className="light" onClick={() => open("settings")}>
            <Settings /> Cài đặt chuyến
          </button>
        </section>
      )}
      {db && !readOnly && (
        <section className="danger-zone">
          <h3>{owner ? "Xóa chuyến đi" : "Rời chuyến đi"}</h3>
          <p>
            {owner
              ? "Xóa toàn bộ lịch trình và chi phí của chuyến. Không thể hoàn tác."
              : "Bạn sẽ không còn xem được chuyến đi, nhưng lịch sử chi phí vẫn được giữ."}
          </p>
          {owner ? (
            <button
              className="danger-button"
              disabled={busy}
              onClick={() => {
                if (
                  !confirm(
                    "Xóa vĩnh viễn chuyến đi, lịch và chi phí của tất cả thành viên?",
                  )
                )
                  return;
                void run(async () => {
                  await deleteTrip(t, user);
                  forgetTrip(t.id);
                  router.replace("/trips");
                  router.refresh();
                });
              }}
            >
              <Trash2 /> Xóa chuyến đi
            </button>
          ) : (
            <button
              className="danger-button"
              disabled={busy}
              onClick={() => {
                if (
                  !confirm(
                    "Rời chuyến đi? Lịch sử chi phí của bạn vẫn được giữ lại.",
                  )
                )
                  return;
                void run(async () => {
                  await leaveTrip(t, user);
                  forgetTrip(t.id);
                  router.replace("/trips");
                  router.refresh();
                });
              }}
            >
              <LogOut /> Rời chuyến đi
            </button>
          )}
        </section>
      )}
    </div>
  );
}
