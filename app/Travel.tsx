"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Plus, ListChecks, FileText } from "lucide-react";
import { Dashboard } from "./Dashboard";
import { Sidebar, tabs, labels } from "./components/Sidebar";
import { loginPath } from "./lib/supabase/auth-flow";
import { Members } from "./screens/Members";
import type { DialogState, Open } from "./forms/dialog";
import { day, type Trip } from "./model";
import { configuration, db } from "./lib/storage";
import { date, orderTrips } from "./lib/trips";
import { useTravel } from "./hooks/useTravel";

// The dashboard is the common entry page; keep heavy features out of
// its initial bundle until the corresponding screen/dialog is opened.
const PanelLoading = () => (
  <section role="status" aria-busy="true">
    Đang tải…
  </section>
);
const CameraLoading = () => (
  <main className="auth auth-page" role="status" aria-busy="true">
    Đang chuẩn bị camera…
  </main>
);
const DialogLoading = () => (
  <div className="overlay">
    <section role="status" aria-busy="true">
      Đang mở biểu mẫu…
    </section>
  </div>
);
const Profile = dynamic(
  () => import("./screens/Profile").then((m) => m.Profile),
  { loading: PanelLoading },
);
const Invitation = dynamic(
  () => import("./screens/Invitation").then((m) => m.Invitation),
  { loading: PanelLoading },
);
const Schedule = dynamic(
  () => import("./screens/Schedule").then((m) => m.Schedule),
  { loading: PanelLoading },
);
const Expenses = dynamic(
  () => import("./screens/Expenses").then((m) => m.Expenses),
  { loading: PanelLoading },
);
const Packing = dynamic(
  () => import("./screens/Packing").then((m) => m.Packing),
  { loading: PanelLoading },
);
const TripSummary = dynamic(
  () => import("./screens/TripSummary").then((m) => m.TripSummary),
  { loading: PanelLoading },
);
const Album = dynamic(() => import("./screens/Album").then((m) => m.Album), {
  ssr: false,
  loading: PanelLoading,
});
const PoseCamera = dynamic(
  () => import("./screens/PoseCamera").then((m) => m.PoseCamera),
  { ssr: false, loading: CameraLoading },
);
const TravelDialog = dynamic(
  () => import("./forms/TravelDialog").then((m) => m.TravelDialog),
  { ssr: false, loading: DialogLoading },
);

export default function Travel({ path }: { path: string[] }) {
  const [root, id, tab] = path;
  const {
    trips,
    user,
    who,
    avatar,
    email,
    ready,
    error,
    loadFailed,
    setError,
    preview,
    now,
    busy,
    run,
    save,
    syncStatus,
  } = useTravel(root, id);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [dialogSnapshot, setDialogSnapshot] = useState<Trip>();
  const [selected, pick] = useState("");
  const open: Open = (kind, item) => {
    setError("");
    setDialog({ kind, item });
    setDialogSnapshot(
      kind === "create" ? undefined : trips.find((t) => t.id === id),
    );
  };
  const close = () => {
    if (!busy) {
      setDialog(null);
      setDialogSnapshot(undefined);
      setError("");
    }
  };
  const warning = error && <p role="alert">{error}</p>;
  if (!ready)
    return (
      <main className="auth auth-page" aria-busy="true">
        <section role="status">Đang tải chuyến đi…</section>
      </main>
    );

  if (configuration.mode === "invalid" || loadFailed)
    return (
      <main className="auth">
        <section>
          <h1>ViVu</h1>
          {warning}
          <button onClick={() => location.reload()}>Thử lại</button>
        </section>
      </main>
    );
  if (!user)
    return (
      <main className="auth auth-page">
        <section>
          <h1>ViVu</h1>
          {warning}
          <Link className="button" href={loginPath("/" + path.join("/"))}>
            Đăng nhập
          </Link>
        </section>
      </main>
    );
  const t = trips.find((x) => x.id === id);
  if (root === "trips" && tab === "pose" && t)
    return (
      <PoseCamera
        key={user + ":" + t.id}
        tripId={t.id}
        tripName={t.name}
        tripPlace={t.place}
        userId={user}
      />
    );
  const owner = t?.owner === user;
  const activeDialog =
    dialog && (dialog.kind === "create" || (t && dialogSnapshot?.id === t.id));
  const staleDialog = Boolean(
    t && dialogSnapshot && t.version !== dialogSnapshot.version,
  );
  const syncLabel = {
    demo: "",
    connecting: "Đang kết nối",
    live: "Đồng bộ trực tiếp",
    polling: "Đồng bộ định kỳ",
    stale: "Mất kết nối · dữ liệu có thể cũ",
  }[syncStatus];
  const today = day(0, now);
  const current =
    (t && selected >= t.start && selected <= t.end ? selected : "") ||
    (t && today >= t.start && today <= t.end ? today : t?.start) ||
    today;

  const ordered = orderTrips(trips, today);
  const focus = t || ordered[0];
  const addCost = (
    <button onClick={() => open("addExpense")}>
      <Plus />
      Ghi khoản chi
    </button>
  );
  const addActivity = (
    <button onClick={() => open("addActivity")}>
      <Plus />
      Thêm hoạt động
    </button>
  );

  return (
    <>
      <div className="shell">
        <Sidebar
          trips={ordered}
          trip={focus}
          who={who}
          avatar={avatar}
          tab={tab}
          logout={
            db
              ? () =>
                  void run(async () => {
                    const { error } = await db.auth.signOut({ scope: "local" });
                    if (error)
                      throw Error("Không thể đăng xuất. Vui lòng thử lại.");
                    location.replace("/login");
                  })
              : undefined
          }
        />
        <main>
          {!activeDialog && warning}
          {syncLabel && (
            <p className="sync-status" role="status">
              <span
                className={syncStatus === "live" ? "sync-live" : "sync-dot"}
              />
              {syncLabel}
            </p>
          )}
          {root === "profile" || root === "settings" ? (
            <Profile
              name={who}
              email={email}
              avatar={avatar}
              run={run}
              busy={busy}
              settings={root === "settings"}
            />
          ) : root === "invite" ? (
            <Invitation preview={preview} run={run} id={id} who={who} />
          ) : !id ? (
            <Dashboard
              user={user}
              today={today}
              trips={ordered}
              who={who}
              create={() => open("create")}
            />
          ) : !t ? (
            <section>
              <p>
                Chuyến đi không còn tồn tại hoặc bạn không có quyền truy cập.
              </p>
              <Link href="/trips">Quay lại danh sách chuyến đi</Link>
            </section>
          ) : (
            <div className="workspace">
              <article>
                <div className="bar">
                  <div>
                    <p>
                      {t.name} · {date(t.start)} – {date(t.end)}
                    </p>
                    <h1>
                      {tab === "checklist"
                        ? "Hành lý"
                        : tab === "summary"
                          ? "Tổng hợp"
                          : labels[tabs.indexOf(tab)]}
                    </h1>
                  </div>
                  {tab === "itinerary"
                    ? addActivity
                    : tab === "album" ||
                        tab === "checklist" ||
                        tab === "summary"
                      ? null
                      : tab === "members"
                        ? owner && (
                            <button onClick={() => open("invite")}>
                              <Plus />
                              Mời bạn
                            </button>
                          )
                        : addCost}
                </div>

                {tab === "itinerary" && (
                  <div className="trip-tool-row">
                    <Link
                      className="button light"
                      href={"/trips/" + t.id + "/checklist"}
                    >
                      <ListChecks />
                      Chuẩn bị hành lý
                    </Link>
                    <Link
                      className="button light"
                      href={"/trips/" + t.id + "/summary"}
                    >
                      <FileText />
                      Tổng hợp & xuất
                    </Link>
                  </div>
                )}
                {tab === "checklist" && (
                  <Packing
                    key={user + ":" + t.id}
                    tripId={t.id}
                    userId={user}
                    place={t.place}
                  />
                )}
                {tab === "summary" && <TripSummary trip={t} />}
                {(tab === "today" || tab === "itinerary") && (
                  <Schedule
                    trip={t}
                    tab={tab}
                    current={current}
                    pick={pick}
                    now={now}
                    today={today}
                    open={open}
                    run={run}
                    save={save}
                  />
                )}
                {tab === "expenses" && (
                  <Expenses
                    trip={t}
                    user={user}
                    open={open}
                    run={run}
                    save={save}
                  />
                )}
                {tab === "album" && (
                  <Album
                    key={user + ":" + t.id}
                    tripId={t.id}
                    userId={user}
                    owner={owner}
                  />
                )}
                {tab === "members" && (
                  <Members
                    trip={t}
                    user={user}
                    open={open}
                    run={run}
                    save={save}
                  />
                )}
              </article>
            </div>
          )}
        </main>
      </div>

      {activeDialog && dialog && (
        <TravelDialog
          dialog={dialog}
          trip={dialogSnapshot}
          user={user}
          who={who}
          today={today}
          current={current}
          pick={pick}
          close={close}
          run={run}
          save={save}
          busy={busy}
          warning={
            <>
              {staleDialog && (
                <p role="alert">
                  Dữ liệu vừa thay đổi. Đóng và mở lại biểu mẫu để cập nhật.
                </p>
              )}
              {warning}
            </>
          }
        />
      )}
    </>
  );
}
