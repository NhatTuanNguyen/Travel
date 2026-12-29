"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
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
import { TravelLoading, TravelPanelLoading, travelLoadingView } from "./components/TravelLoading";
import { Sidebar, tabs, labels } from "./components/Sidebar";
import { loginPath } from "./lib/supabase/auth-flow";
import { Members } from "./screens/Members";
import type { DialogState, Open } from "./forms/dialog";
import { day, type Trip } from "./model";
import { configuration, db } from "./lib/storage";
import { date, orderTrips, statusOf } from "./lib/trips";
import { useTravel } from "./hooks/useTravel";
import type { AdminPageState } from "./lib/admin/server";
import { useAdminRoleState } from "./hooks/useAdminRole";
import { useDemoTrip } from "./hooks/useDemoTrip";
import { DEMO_TRIP_PATH, previewTrip } from "./lib/demo-trip/preview";
import { DemoTripCopy } from "./components/DemoTripCard";
import { DemoAlbum, DemoPacking } from "./screens/DemoTripExtras";
import demoStyles from "./components/DemoTrip.module.css";

// The dashboard is the common entry page; keep heavy features out of
// its initial bundle until the corresponding screen/dialog is opened.
const PanelLoading = TravelPanelLoading;
const AdminWorkspace = dynamic(
  () => import("./admin/AdminWorkspace").then((m) => m.AdminWorkspace),
  { loading: () => <main className="auth auth-page" role="status"><h1>Quản trị ViVu</h1><p>Đang mở quản trị…</p></main> },
);
const FeedbackWorkspace = dynamic(
  () => import("./feedback/UserFeedback").then((m) => m.UserFeedback),
  { loading: () => <main className="auth auth-page" role="status"><h1>Góp ý cho ViVu</h1><p>Đang mở góp ý…</p></main> },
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

export default function Travel({ path, initialAdmin }: { path: string[]; initialAdmin?: AdminPageState }) {
  const [root, id] = path;
  const data = useTravel(root, id);
  const demo = useDemoTrip(data.user, Boolean(db && data.user && !data.signingOut));
  if (data.signingOut)
    return (
      <main className="auth auth-page" role="status" aria-live="polite" aria-busy="true">
        <section className="logout-progress">
          <h1>ViVu</h1>
          <span className="sync-dot" aria-hidden="true" />
          <p>Đang đăng xuất an toàn…</p>
        </section>
      </main>
    );
  if (!data.ready || !data.user || data.loadFailed)
    return <TravelView path={path} data={data} demo={demo} key={data.user} />;
  return (
    <WorkspaceAccount key={data.user} path={path} data={data} demo={demo} initialAdmin={initialAdmin} />
  );
}

function WorkspaceAccount({ path, data, demo, initialAdmin }: {
  path: string[];
  data: ReturnType<typeof useTravel>;
  demo: ReturnType<typeof useDemoTrip>;
  initialAdmin?: AdminPageState;
}) {
  const [root, id] = path;
  const activeAdmin = root === "admin";
  const activeFeedback = root === "feedback";
  const currentAdminPath = activeAdmin ? "/" + path.join("/") : null;
  const [lastAdmin, setLastAdmin] = useState(currentAdminPath);
  const [feedbackVisited, setFeedbackVisited] = useState(activeFeedback);
  if (currentAdminPath && currentAdminPath !== lastAdmin) setLastAdmin(currentAdminPath);
  if (activeFeedback && !feedbackVisited) setFeedbackVisited(true);
  const checkedRole = useAdminRoleState(data.user, Boolean(db));
  const serverAllowed = initialAdmin?.kind === "allowed" && initialAdmin.userId === data.user;
  const allowed = checkedRole ?? (serverAllowed ? true : initialAdmin?.kind === "denied" ? false : undefined);
  useEffect(() => {
    if (!db || !data.user) return;
    const network = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (network?.saveData || network?.effectiveType?.includes("2g")) return;
    const timer = window.setTimeout(() => {
      void import("./feedback/UserFeedback").catch(() => {});
      if (allowed === true) void import("./admin/AdminWorkspace").catch(() => {});
    }, 100);
    return () => window.clearTimeout(timer);
  }, [data.user, allowed]);
  return (
    <>
      {!activeAdmin && !activeFeedback && (
        <TravelView key={root + ":" + (id ?? "") + ":" + data.user} path={path} data={data} demo={demo} />
      )}
      {(currentAdminPath || lastAdmin) && (
        <div hidden={!activeAdmin} inert={!activeAdmin}>
          <AdminWorkspace user={data.user} path={currentAdminPath ?? lastAdmin!} visible={activeAdmin} allowed={allowed} />
        </div>
      )}
      {feedbackVisited && (
        <div hidden={!activeFeedback} inert={!activeFeedback}>
          <FeedbackWorkspace configured={Boolean(db)} accountId={data.user} visible={activeFeedback} />
        </div>
      )}
    </>
  );
}

function TravelView({
  path,
  data,
  demo,
}: {
  path: string[];
  data: ReturnType<typeof useTravel>;
  demo: ReturnType<typeof useDemoTrip>;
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
  const isDemo = root === "demo-trip";
  const [demoStart] = useState(() => day());
  const demoTrip = useMemo(
    () => (demo.record ? previewTrip(demo.record, demoStart) : undefined),
    [demo.record, demoStart],
  );
  const tripPath = isDemo ? DEMO_TRIP_PATH : "/trips/" + id;
  const screenSave: typeof save = isDemo
    ? async () => {
        throw Error("Chuyến đi mẫu chỉ xem.");
      }
    : save;
  const screenRun: typeof run = isDemo ? async () => {} : run;
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [dialogSnapshot, setDialogSnapshot] = useState<Trip>();
  const [selected, pick] = useState("");
  // Warm frequently-used screen code only after the first usable render.
  // The camera, album data, and export code stay on demand.
  useEffect(() => {
    if (!ready || !user || (root !== "trips" && !isDemo)) return;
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
  }, [ready, user, root, id, isDemo]);
  const open: Open = (kind, item) => {
    if (isDemo) return;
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
  if (!ready) return <TravelLoading view={travelLoadingView(root, id)} />;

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
  const t = isDemo ? demoTrip : trips.find((x) => x.id === id);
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
  const owner = !isDemo && t?.owner === user;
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
  const today = isDemo ? demoStart : day(0, now);
  const screenNow = isDemo ? new Date(demoStart + "T01:00:00Z") : now;
  const current =
    (t && selected >= t.start && selected <= t.end ? selected : "") ||
    (t && today >= t.start && today <= t.end ? today : t?.start) ||
    today;

  const ordered = orderTrips(trips, today);
  const selectedTrip = (root === "trips" || isDemo) && id ? t : undefined;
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
          logout={db ? () => void data.logout() : undefined}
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
              <Invitation
                key={id + ":" + user}
                preview={preview}
                run={run}
                id={id}
                who={who}
                user={user}
                busy={busy}
              />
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
              demo={demo}
            />
          ) : isDemo && !t ? (
            demo.loading ? (
              <PanelLoading />
            ) : (
              <section className="empty-state">
                <h2>
                  {demo.failed
                    ? "Không thể tải chuyến đi mẫu"
                    : "Chuyến đi mẫu hiện chưa khả dụng"}
                </h2>
                <p>{demo.failed || "Mẫu có thể đã được quản trị viên tắt."}</p>
                {demo.failed && (
                  <button className="light" onClick={demo.reload}>
                    Thử lại
                  </button>
                )}
                <TravelLink href="/trips">
                  Quay lại danh sách chuyến đi
                </TravelLink>
              </section>
            )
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
                  {isDemo && demo.record && (
                    <section
                      className={demoStyles.readOnlyBanner}
                      aria-label="Chuyến đi mẫu chỉ xem"
                    >
                      <div>
                        <strong>Chuyến đi mẫu · Chỉ xem</strong>
                        <p>
                          Dữ liệu minh họa, không phải giao dịch thật. Tab Hôm
                          nay mô phỏng lúc 8:00 ngày đầu tiên.
                        </p>
                      </div>
                      <details className={demoStyles.copyDetails}>
                        <summary>Sao chép thành chuyến riêng</summary>
                        <DemoTripCopy
                          key={user}
                          user={user}
                          record={demo.record}
                          reload={demo.reload}
                        />
                      </details>
                    </section>
                  )}
                  <div className="trip-page-title">
                    <h1>
                      {tab === "checklist"
                        ? "Hành lý"
                        : tab === "summary"
                          ? "Tổng hợp"
                          : labels[tabs.indexOf(tab)]}
                    </h1>
                    {!isDemo &&
                    (tab === "itinerary" ||
                      (tab === "today" && statusOf(t, today) === 0)) ? (
                      addActivity
                    ) : !isDemo && tab === "expenses" ? (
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
                      href={tripPath + "/checklist"}
                    >
                      <ListChecks />
                      Chuẩn bị hành lý
                    </TravelLink>
                    <TravelLink
                      className="button light"
                      href={tripPath + "/summary"}
                    >
                      <FileText />
                      Tổng hợp & xuất
                    </TravelLink>
                  </div>
                )}
                {tab === "checklist" &&
                  (isDemo ? (
                    <DemoPacking place={t.place} />
                  ) : (
                    <Packing
                      key={user + ":" + t.id}
                      tripId={t.id}
                      userId={user}
                      place={t.place}
                    />
                  ))}
                {tab === "summary" && (
                  <TripSummary trip={t} readOnly={isDemo} />
                )}
                {(tab === "today" || tab === "itinerary") && (
                  <Schedule
                    trip={t}
                    tab={tab}
                    current={current}
                    pick={pick}
                    now={screenNow}
                    today={today}
                    open={open}
                    run={screenRun}
                    save={screenSave}
                    readOnly={isDemo}
                  />
                )}
                {tab === "expenses" && (
                  <Expenses
                    trip={t}
                    user={user}
                    open={open}
                    run={screenRun}
                    save={screenSave}
                    busy={busy}
                    readOnly={isDemo}
                  />
                )}
                {tab === "album" &&
                  (isDemo ? (
                    <DemoAlbum />
                  ) : (
                    <Album
                      key={user + ":" + t.id}
                      tripId={t.id}
                      userId={user}
                      owner={owner}
                    />
                  ))}
                {tab === "members" && (
                  <Members
                    trip={t}
                    user={user}
                    open={open}
                    run={screenRun}
                    save={screenSave}
                    forgetTrip={isDemo ? () => {} : forgetTrip}
                    busy={busy}
                    readOnly={isDemo}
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
