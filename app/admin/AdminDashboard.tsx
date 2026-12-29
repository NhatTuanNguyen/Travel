"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Settings2,
  Users,
  MapPin,
  Briefcase,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { adminFetch } from "../lib/admin/client";
import styles from "./admin.module.css";

const endpoint = "/api/admin/manage";
const fmt = (n: number) => n.toLocaleString("vi-VN");
const formatDate = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(+date)
    ? date.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
    : "—";
};
const stateLabels = {
  normal: "Bình thường",
  follow_up: "Cần theo dõi",
  resolved: "Đã xử lý",
};
type State = keyof typeof stateLabels;
type Overview = {
  users: number;
  trips: number;
  members: number;
  tripReviews: number;
  userReviews: number;
  features: Record<
    "itinerary" | "expenses" | "settlements" | "packing" | "album",
    number
  >;
};
type Review = {
  id: string;
  name: string;
  state: State;
  note: string;
  revision: number;
};
type UserRow = Review & {
  email: string;
  isAdmin: boolean;
  createdAt?: string | null;
  tripCount: number;
};
type TripRow = Review & {
  destination: string;
  ownerId: string;
  start: string;
  end: string;
  memberCount: number;
  activityCount: number;
  expenseCount: number;
};
type Rows = { total: number; items: (UserRow | TripRow)[] };
type Settings = {
  feedbackEnabled: boolean;
  demoTripsEnabled: boolean;
  revision: number;
};
type Audit = {
  id: string;
  actorId: string | null;
  action: string;
  targetId: string | null;
  createdAt: string;
};

function useAdminData<T>(url: string) {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{
    key: string;
    data?: T;
    error?: string;
  }>();
  const key = url + ":" + String(tick);
  useEffect(() => {
    let current = true;
    adminFetch<T>(url).then(
      (data) => {
        if (current) setState({ key, data });
      },
      (error: Error) => {
        if (current) setState({ key, error: error.message });
      },
    );
    return () => {
      current = false;
    };
  }, [key, url]);
  return {
    data: state?.key === key ? state.data : undefined,
    error: state?.key === key ? state.error : undefined,
    reload: () => setTick((value) => value + 1),
  };
}

function FetchState({ error, retry }: { error?: string; retry: () => void }) {
  if (error)
    return (
      <div className={styles.alert} role="alert">
        {error}
        <button type="button" onClick={retry}>
          <RefreshCw /> Tải lại
        </button>
      </div>
    );
  return (
    <p className={styles.loading} role="status">
      Đang tải dữ liệu…
    </p>
  );
}
function Badge({ state }: { state: State }) {
  return (
    <span className={styles.state} data-state={state}>
      {stateLabels[state]}
    </span>
  );
}

function OverviewPanel() {
  const view = useAdminData<Overview>(endpoint + "?op=overview");
  if (!view.data) return <FetchState error={view.error} retry={view.reload} />;
  const d = view.data;
  const stats = [
    [Users, "Tài khoản đã đăng ký", d.users],
    [Briefcase, "Chuyến đi", d.trips],
    [Activity, "Tài khoản tham gia chuyến", d.members],
    [ClipboardList, "Hồ sơ cần theo dõi", d.userReviews + d.tripReviews],
  ] as const;
  const features = [
    ["Lịch trình", d.features.itinerary],
    ["Chi phí", d.features.expenses],
    ["Thanh toán", d.features.settlements],
    ["Checklist", d.features.packing],
    ["Album ảnh", d.features.album],
  ] as const;
  return (
    <>
      <div className={styles.stats}>
        {stats.map(([Icon, label, value]) => (
          <div className={styles.stat} key={label}>
            <span className={styles.statLabel}>
              <Icon aria-hidden="true" /> {label}
            </span>
            <strong>{fmt(value)}</strong>
          </div>
        ))}
      </div>
      <section className={styles.panel}>
        <h2>Mức sử dụng tính năng</h2>
        <p>
          Số chuyến đi có dữ liệu của từng tính năng. Không theo dõi lượt thao
          tác cá nhân.
        </p>
        <div className={styles.features}>
          {features.map(([label, amount]) => (
            <div className={styles.feature} key={label}>
              <span>{label}</span>
              <div
                className={styles.track}
                role="progressbar"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={Math.max(d.trips, 1)}
                aria-valuenow={amount}
              >
                <div
                  className={styles.fill}
                  style={{
                    width:
                      Math.min(100, d.trips ? (amount / d.trips) * 100 : 0) +
                      "%",
                  }}
                />
              </div>
              <strong>{fmt(amount)}</strong>
            </div>
          ))}
        </div>
      </section>
      <section className={styles.panel}>
        <h2>Quản lý nội dung</h2>
        <div className={styles.actions}>
          <Link prefetch={false} className="button" href="/admin/demo-trips">
            Chuyến đi mẫu <ArrowRight />
          </Link>
          <Link prefetch={false} className="button" href="/admin/feedback">
            Góp ý người dùng <ArrowRight />
          </Link>
        </div>
      </section>
    </>
  );
}

function ReviewForm({
  item,
  kind,
  close,
  saved,
}: {
  item: Review;
  kind: "users" | "trips";
  close: () => void;
  saved: () => void;
}) {
  const [state, setState] = useState<State>(item.state);
  const [note, setNote] = useState(item.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await adminFetch(endpoint, {
        method: "PATCH",
        body: JSON.stringify({
          op: kind === "users" ? "review_user" : "review_trip",
          payload: { id: item.id, state, note, revision: item.revision },
        }),
      });
      saved();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể lưu.");
      setBusy(false);
    }
  }
  return (
    <form className={styles.edit} onSubmit={submit}>
      <h3>Rà soát: {item.name || item.id}</h3>
      <label>
        Trạng thái rà soát
        <select
          aria-label="Trạng thái rà soát"
          value={state}
          onChange={(e) => setState(e.target.value as State)}
          disabled={busy}
        >
          {Object.entries(stateLabels).map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Ghi chú nội bộ (không nhập thông tin nhạy cảm)
        <textarea
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={busy}
        />
      </label>
      {error && (
        <p role="alert" className={styles.alert}>
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button disabled={busy} type="submit">
          {busy ? "Đang lưu…" : "Lưu rà soát"}
        </button>
        <button type="button" onClick={close} disabled={busy}>
          Đóng
        </button>
      </div>
    </form>
  );
}

const pageSize = 20;
function ReviewList({ kind }: { kind: "users" | "trips" }) {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [state, setState] = useState("all");
  const [offset, setOffset] = useState(0);
  const [edit, setEdit] = useState<Review>();
  const [success, setSuccess] = useState(false);
  const params = new URLSearchParams({
    op: kind,
    q: query,
    state,
    offset: String(offset),
    limit: String(pageSize),
  });
  const list = useAdminData<Rows>(endpoint + "?" + params);
  const search = (event: FormEvent) => {
    event.preventDefault();
    setQuery(draft.trim());
    setOffset(0);
    setEdit(undefined);
    setSuccess(false);
  };
  return (
    <section className={styles.panel}>
      <h2>{kind === "users" ? "Người dùng" : "Chuyến đi"}</h2>
      <p>
        Rà soát để hỗ trợ người dùng. Trạng thái chỉ dùng nội bộ, không khóa tài
        khoản, không xóa chuyến đi và không mở quyền xem nội dung riêng tư.
      </p>
      <form className={styles.filters} onSubmit={search}>
        <label>
          Tìm kiếm
          <input
            placeholder={
              kind === "users"
                ? "Tên, email hoặc ID"
                : "Tên chuyến, điểm đến hoặc ID"
            }
            value={draft}
            maxLength={120}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <label>
          Trạng thái
          <select
            value={state}
            onChange={(e) => {
              setState(e.target.value);
              setOffset(0);
              setEdit(undefined);
              setSuccess(false);
            }}
          >
            <option value="all">Tất cả</option>
            {Object.entries(stateLabels).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Tìm kiếm</button>
      </form>
      {success && (
        <p className={styles.success} role="status">
          Đã lưu rà soát.
        </p>
      )}
      {edit && (
        <ReviewForm
          key={edit.id + ":" + edit.revision}
          item={edit}
          kind={kind}
          close={() => setEdit(undefined)}
          saved={() => {
            setEdit(undefined);
            setSuccess(true);
            list.reload();
          }}
        />
      )}
      {!list.data ? (
        <FetchState error={list.error} retry={list.reload} />
      ) : list.data.items.length === 0 ? (
        <p className={styles.empty}>Không có kết quả phù hợp.</p>
      ) : (
        <div className={styles.cards}>
          {list.data.items.map((item) => (
            <article key={item.id} className={styles.card}>
              <div>
                <h3>
                  {item.name ||
                    ("email" in item ? item.email : "") ||
                    "Chưa đặt tên"}
                </h3>
                {"email" in item ? (
                  <>
                    <p>{item.email || "Không có email"}</p>
                    <div className={styles.cardMeta}>
                      <span>
                        {item.isAdmin ? "Quản trị viên" : "Người dùng"}
                      </span>
                      <span>Tham gia: {fmt(item.tripCount)} chuyến</span>
                      <span>Ngày tạo: {formatDate(item.createdAt)}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <p>
                      <MapPin
                        aria-hidden="true"
                        style={{ display: "inline", width: 14, height: 14 }}
                      />{" "}
                      {item.destination || "Chưa có địa điểm"} ·{" "}
                      {formatDate(item.start)} – {formatDate(item.end)}
                    </p>
                    <div className={styles.cardMeta}>
                      <span>{fmt(item.memberCount)} thành viên</span>
                      <span>{fmt(item.activityCount)} hoạt động</span>
                      <span>{fmt(item.expenseCount)} khoản chi</span>
                    </div>
                    <small>Chủ chuyến: {item.ownerId}</small>
                  </>
                )}
                <p>
                  <small>ID: {item.id}</small>
                </p>
                {item.note && (
                  <p>
                    <small>Ghi chú: {item.note}</small>
                  </p>
                )}
              </div>
              <div className={styles.cardAction}>
                <Badge state={item.state} />
                <button
                  type="button"
                  onClick={() => {
                    setEdit(item);
                    setSuccess(false);
                  }}
                  aria-label={
                    "Rà soát " +
                    (item.name ||
                      ("email" in item ? item.email : "") ||
                      item.id)
                  }
                >
                  Rà soát
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {list.data && (
        <div className={styles.pager}>
          <small>
            {fmt(list.data.total)} kết quả · Trang{" "}
            {Math.floor(offset / pageSize) + 1}
          </small>
          <div>
            <button
              type="button"
              disabled={!offset}
              onClick={() => {
                setOffset(Math.max(0, offset - pageSize));
                setEdit(undefined);
              }}
            >
              Trước
            </button>
            <button
              type="button"
              disabled={offset + pageSize >= list.data.total}
              onClick={() => {
                setOffset(offset + pageSize);
                setEdit(undefined);
              }}
            >
              Sau
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
function SettingsEditor({
  settings,
  reload,
  savedAudit,
}: {
  settings: Settings;
  reload: () => void;
  savedAudit: () => void;
}) {
  const [current, setCurrent] = useState(settings);
  const [draft, setDraft] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const dirty =
    draft.feedbackEnabled !== current.feedbackEnabled ||
    draft.demoTripsEnabled !== current.demoTripsEnabled;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !dirty) return;
    setBusy(true);
    setSaved(false);
    setError("");
    try {
      const updated = await adminFetch<Settings>(endpoint, {
        method: "PATCH",
        body: JSON.stringify({
          op: "settings_update",
          payload: draft,
        }),
      });
      setCurrent(updated);
      setDraft(updated);
      setSaved(true);
      savedAudit();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Không thể lưu cấu hình.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className={styles.settings} onSubmit={save}>
      <label className={styles.setting}>
        <span>
          <strong>Nhận góp ý</strong>
          <small>
            Cho phép người dùng gửi góp ý mới. Dữ liệu cũ vẫn được giữ lại.
          </small>
        </span>
        <input
          type="checkbox"
          checked={draft.feedbackEnabled}
          onChange={(e) => {
            setDraft({ ...draft, feedbackEnabled: e.target.checked });
            setSaved(false);
          }}
          disabled={busy}
        />
      </label>
      <label className={styles.setting}>
        <span>
          <strong>Chuyến đi mẫu</strong>
          <small>
            Cho phép xem và sao chép các mẫu đã bật. Chuyến riêng đã sao chép
            không thay đổi.
          </small>
        </span>
        <input
          type="checkbox"
          checked={draft.demoTripsEnabled}
          onChange={(e) => {
            setDraft({ ...draft, demoTripsEnabled: e.target.checked });
            setSaved(false);
          }}
          disabled={busy}
        />
      </label>
      {error && (
        <div role="alert" className={styles.alert}>
          {error}
          <button type="button" onClick={reload}>
            Tải lại cấu hình
          </button>
        </div>
      )}
      {saved && (
        <p role="status" className={styles.success}>
          <CheckCircle2 /> Đã lưu.
        </p>
      )}
      <button type="submit" disabled={busy || !dirty}>
        {busy ? "Đang lưu…" : "Lưu cấu hình"}
      </button>
    </form>
  );
}
function SettingsPanel() {
  const settings = useAdminData<Settings>(endpoint + "?op=settings");
  const recent = useAdminData<Audit[]>(endpoint + "?op=audit");
  return (
    <>
      <section className={styles.panel}>
        <h2>Cấu hình hệ thống</h2>
        <p>Chỉ cấu hình tính năng, không chứa khóa API hoặc mật khẩu.</p>
        {!settings.data ? (
          <FetchState error={settings.error} retry={settings.reload} />
        ) : (
          <SettingsEditor
            key={settings.data.revision}
            settings={settings.data}
            reload={settings.reload}
            savedAudit={recent.reload}
          />
        )}
      </section>
      <section className={styles.panel}>
        <h2>Nhật ký quản trị gần đây</h2>
        {!recent.data ? (
          <FetchState error={recent.error} retry={recent.reload} />
        ) : recent.data.length ? (
          <div className={styles.cards}>
            {recent.data.map((a) => (
              <article className={styles.card} key={a.id}>
                <div>
                  <h3>
                    {a.action === "settings"
                      ? "Đổi cấu hình"
                      : a.action === "review_user"
                        ? "Rà soát tài khoản"
                        : "Rà soát chuyến đi"}
                  </h3>
                  <p>
                    <small>Admin: {a.actorId || "Đã xóa tài khoản"}</small>
                  </p>
                  {a.targetId && (
                    <p>
                      <small>Đối tượng: {a.targetId}</small>
                    </p>
                  )}
                </div>
                <small>{formatDate(a.createdAt)}</small>
              </article>
            ))}
          </div>
        ) : (
          <p className={styles.empty}>Chưa có thay đổi quản trị.</p>
        )}
      </section>
    </>
  );
}

export function AdminDashboard() {
  const [tab, setTab] = useState<"overview" | "users" | "trips" | "settings">(
    "overview",
  );
  const tabs = [
    ["overview", "Tổng quan", Activity],
    ["users", "Người dùng", Users],
    ["trips", "Chuyến đi", Briefcase],
    ["settings", "Cấu hình", Settings2],
  ] as const;
  return (
    <>
      <div className={styles.heading}>
        <h1>Quản trị ViVu</h1>
        <p>Quản lý hệ thống và hỗ trợ cộng đồng ViVu.</p>
      </div>
      <div className={styles.tabs} role="group" aria-label="Mục quản trị">
        {tabs.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            <Icon aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <div style={{ marginTop: 16 }}>
        {tab === "overview" && <OverviewPanel />}
        {tab === "users" && <ReviewList key="users" kind="users" />}
        {tab === "trips" && <ReviewList key="trips" kind="trips" />}
        {tab === "settings" && <SettingsPanel />}
      </div>
    </>
  );
}
