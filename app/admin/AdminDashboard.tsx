"use client";

import { invalidateDemo, invalidateFeedback } from "../lib/demo-trip/invalidation";

import { memo, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Users,
  MapPin,
  Briefcase,
  RefreshCw,
} from "lucide-react";
import { AdminRequestError } from "../lib/admin/client";
import { useAdminRequest } from "../lib/admin/session";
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
// A panel mounts only on its first visit. Keep its result and its local form
// state during navigation; refresh only on an explicit reload or a relevant
// mutation. Overview invalidations are deferred until it is visible again.
function useAdminData<T>(url: string, visible = true, revision = 0) {
  const request = useAdminRequest();
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{
    key: string;
    data?: T;
    error?: string;
    updatedAt?: number;
  }>();
  const settledKey = useRef("");
  const key = url + ":" + String(tick) + ":" + String(revision);
  useEffect(() => {
    if (!visible || settledKey.current === key) return;
    let current = true;
    request<T>(url).then(
      (data) => {
        if (current) {
          settledKey.current = key;
          setState({ key, data, updatedAt: Date.now() });
        }
      },
      (error: Error) => {
        if (current) {
          settledKey.current = key;
          setState({ key, error: error.message });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [key, url, visible, request]);
  return {
    data: state?.key === key ? state.data : undefined,
    error: state?.key === key ? state.error : undefined,
    updatedAt: state?.key === key ? state.updatedAt : undefined,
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

export const OverviewPanel = memo(function OverviewPanel({
  visible,
  revision,
}: {
  visible: boolean;
  revision: number;
}) {
  const view = useAdminData<Overview>(
    endpoint + "?op=overview",
    visible,
    revision,
  );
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
      <div className={styles.dataToolbar}>
        <small>
          {view.updatedAt
            ? "Cập nhật " +
              new Date(view.updatedAt).toLocaleTimeString("vi-VN", {
                hour: "2-digit",
                minute: "2-digit",
              })
            : ""}
        </small>
        <button type="button" className="light" onClick={view.reload}>
          <RefreshCw /> Làm mới thống kê
        </button>
      </div>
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
    </>
  );
});

function ReviewForm({
  item,
  kind,
  close,
  saved,
  reload,
}: {
  item: Review;
  kind: "users" | "trips";
  close: () => void;
  saved: (overviewChanged: boolean) => void;
  reload: () => void;
}) {
  const request = useAdminRequest();
  const [state, setState] = useState<State>(item.state);
  const [note, setNote] = useState(item.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reconcile, setReconcile] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || reconcile) return;
    setBusy(true);
    setError("");
    try {
      await request(endpoint, {
        method: "PATCH",
        body: JSON.stringify({
          op: kind === "users" ? "review_user" : "review_trip",
          payload: { id: item.id, state, note, revision: item.revision },
        }),
      });
      saved((state === "follow_up") !== (item.state === "follow_up"));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể lưu.");
      if (!(error instanceof AdminRequestError) || error.status === 409 || error.status >= 500) setReconcile(true);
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
        <button disabled={busy || reconcile} type="submit">
          {busy ? "Đang lưu…" : "Lưu rà soát"}
        </button>
        {reconcile && (
          <button type="button" className="light" onClick={() => {
            if (window.confirm("Tải lại danh sách và bỏ biểu mẫu rà soát hiện tại?")) reload();
          }}>
            <RefreshCw /> Tải lại danh sách
          </button>
        )}
        <button type="button" onClick={close} disabled={busy}>
          Đóng
        </button>
      </div>
    </form>
  );
}

const pageSize = 20;
export const ReviewList = memo(function ReviewList({
  kind,
  onOverviewChanged,
}: {
  kind: "users" | "trips";
  onOverviewChanged: () => void;
}) {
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
      <div className={styles.dataToolbar}>
        <h2>
          {kind === "users" ? "Danh sách người dùng" : "Danh sách chuyến đi"}
        </h2>
        <button type="button" className="light" onClick={list.reload}>
          <RefreshCw /> Làm mới
        </button>
      </div>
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
          reload={() => { setEdit(undefined); list.reload(); }}
          saved={(overviewChanged) => {
            setEdit(undefined);
            setSuccess(true);
            list.reload();
            if (overviewChanged) onOverviewChanged();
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
});

function SettingsEditor({
  settings,
  reload,
}: {
  settings: Settings;
  reload: () => void;
}) {
  const request = useAdminRequest();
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
      const updated = await request<Settings>(endpoint, {
        method: "PATCH",
        body: JSON.stringify({
          op: "settings_update",
          payload: draft,
        }),
      });
      if (updated.demoTripsEnabled !== current.demoTripsEnabled) invalidateDemo();
      if (updated.feedbackEnabled !== current.feedbackEnabled) invalidateFeedback();
      setCurrent(updated);
      setDraft(updated);
      setSaved(true);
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
          <strong>Tính năng chuyến đi mẫu</strong>
          <small>
            Công tắc toàn hệ thống. Cho phép xem và sao chép các mẫu đã bật;
            chuyến riêng đã sao chép không thay đổi.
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
        </div>
      )}
      {saved && (
        <p role="status" className={styles.success}>
          <CheckCircle2 /> Đã lưu.
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" disabled={busy || !dirty}>
          {busy ? "Đang lưu…" : "Lưu cấu hình"}
        </button>
        <button
          type="button"
          className="light"
          disabled={busy}
          onClick={() => {
            if (!dirty || window.confirm("Bỏ thay đổi chưa lưu?")) reload();
          }}
        >
          <RefreshCw /> Tải lại cấu hình
        </button>
      </div>
    </form>
  );
}
export const SettingsPanel = memo(function SettingsPanel() {
  const settings = useAdminData<Settings>(endpoint + "?op=settings");
  return (
    <section className={styles.panel}>
      <h2>Tính năng toàn hệ thống</h2>
      <p>
        Dữ liệu đã có vẫn được giữ lại. Quản lý nội dung từng mẫu và phản hồi
        tại mục tương ứng.
      </p>
      {!settings.data ? (
        <FetchState error={settings.error} retry={settings.reload} />
      ) : (
        <SettingsEditor
          key={settings.data.revision}
          settings={settings.data}
          reload={settings.reload}
        />
      )}
    </section>
  );
});
