"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { TravelLink } from "./components/TravelLink";
import {
  Plus,
  ListChecks,
  FileText,
  ArrowLeft,
  CalendarDays,
  MapPin,
} from "lucide-react";
import { Dashboard } from "./Dashboard";
import { Sidebar, tabs, labels } from "./components/Sidebar";
import { loginPath } from "./lib/supabase/auth-flow";
import { Members } from "./screens/Members";
import type { DialogState, Open } from "./forms/dialog";
import { day, type Trip } from "./model";
import { configuration, db } from "./lib/storage";
import { date, orderTrips, statusOf } from "./lib/trips";
import { useTravel } from "./hooks/useTravel";

// The dashboard is the common entry page; keep heavy features out of
// its initial bundle until the corresponding screen/dialog is opened.
const PanelLoading = () => (
  <section className="panel-loading" role="status" aria-busy="true">
    <span className="loading-indicator" aria-hidden="true" />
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
  const [root, id] = path;
  const data = useTravel(root, id);
  return <TravelView key={root + ":" + (id ?? "")} path={path} data={data} />;
}

function TravelView({
  path,
  data,
}: {
  path: string[];
  data: ReturnType<typeof useTravel>;
}) {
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
    routeReady,
    listReady,
    refreshError,
    retry,
    forgetTrip,
  } = data;
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [dialogSnapshot, setDialogSnapshot] = useState<Trip>();
  const [selected, pick] = useState("");
  // Warm frequently-used screen code only after the first usable render.
  // The camera, album data, and export code stay on demand.
  useEffect(() => {
    if (!ready || !user || root !== "trips") return;
    const network = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    if (network?.saveData || network?.effectiveType?.includes("2g")) return;
    const timer = window.setTimeout(() => {
      void import("./screens/Schedule").catch(() => {});
      if (id) void import("./screens/Expenses").catch(() => {});
    }, 500);
    return () => window.clearTimeout(timer);
  }, [ready, user, root, id]);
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
  const pendingPanel = refreshError ? null : <PanelLoading />;
  if (!ready)
    return (
      <main className="auth auth-page" aria-busy="true">
        <section className="panel-loading" role="status">
          <span className="loading-indicator" aria-hidden="true" />
          Đang tải chuyến đi…
        </section>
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
  const selectedTrip = root === "trips" && id ? t : undefined;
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
      <div className={"shell" + (selectedTrip ? " shell-trip" : "")}>
        <Sidebar
          trips={ordered}
          trip={selectedTrip}
          who={who}
          accountId={user}
          avatar={avatar}
          tab={tab}
          root={root}
          syncLabel={syncLabel}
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
          {refreshError && (
            <p className="refresh-warning" role="status">
              {refreshError}{" "}
              <button type="button" className="light" onClick={retry}>
                Thử lại
              </button>
            </p>
          )}
          {(syncStatus === "connecting" || syncStatus === "stale") && (
            <p className="sync-status" role="status">
              <span className="sync-dot" />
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
            routeReady ? (
              <Invitation key={id+":"+user} preview={preview} run={run} id={id} who={who} busy={busy} />
            ) : (
              pendingPanel
            )
          ) : !id && !listReady ? (
            pendingPanel
          ) : !id ? (
            <Dashboard
              user={user}
              live={Boolean(db)}
              today={today}
              now={now}
              trips={ordered}
              who={who}
              create={() => open("create")}
            />
          ) : !t && !routeReady ? (
            pendingPanel
          ) : !t ? (
            <section>
              <p>
                Chuyến đi không còn tồn tại hoặc bạn không có quyền truy cập.
              </p>
              <TravelLink href="/trips">
                Quay lại danh sách chuyến đi
              </TravelLink>
            </section>
          ) : (
            <div className="workspace">
              <article>
                <div className="trip-page-header">
                  <TravelLink className="back-link" href="/trips">
                    <ArrowLeft /> Tất cả chuyến đi
                  </TravelLink>
                  <div className="trip-context-line">
                    <strong>{t.name}</strong>
                    <span>
                      <MapPin />
                      {t.place}
                    </span>
                    <span>
                      <CalendarDays />
                      {t.start === t.end
                        ? date(t.start)
                        : date(t.start) + " – " + date(t.end)}
                    </span>
                  </div>
                  <div className="trip-page-title">
                    <h1>
                      {tab === "checklist"
                        ? "Hành lý"
                        : tab === "summary"
                          ? "Tổng hợp"
                          : labels[tabs.indexOf(tab)]}
                    </h1>
                    {tab === "itinerary" ||
                    (tab === "today" && statusOf(t, today) === 0) ? (
                      addActivity
                    ) : tab === "expenses" ? (
                      addCost
                    ) : tab === "members" && owner ? (
                      <button onClick={() => open("invite")}>
                        <Plus /> Mời bạn
                      </button>
                    ) : null}
                  </div>
                </div>

                {tab === "itinerary" && (
                  <div className="trip-tool-row">
                    <TravelLink
                      className="button light"
                      href={"/trips/" + t.id + "/checklist"}
                    >
                      <ListChecks />
                      Chuẩn bị hành lý
                    </TravelLink>
                    <TravelLink
                      className="button light"
                      href={"/trips/" + t.id + "/summary"}
                    >
                      <FileText />
                      Tổng hợp & xuất
                    </TravelLink>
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
                    busy={busy}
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
                    forgetTrip={forgetTrip}
                    busy={busy}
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
          current={
            tab === "today" && t && today >= t.start && today <= t.end
              ? today
              : current
          }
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
