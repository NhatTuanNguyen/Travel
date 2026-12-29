"use client";

import { useEffect, useRef, useState } from "react";
import { navigateTravel } from "../lib/travel-path";
import {
  ArrowRight,
  CalendarDays,
  Copy,
  MapPin,
  Users,
  Wallet,
} from "lucide-react";
import { day } from "../model";
import {
  cloneDemoTrip,
  DemoRequestError,
  pendingDemoCopy,
  rememberDemoCopy,
} from "../lib/demo-trip/client";
import {
  formatDemoMoney,
  type CloneRequest,
  type DemoTemplateRecord,
} from "../lib/demo-trip/model";
import styles from "./DemoTrip.module.css";
import type { useDemoTrip } from "../hooks/useDemoTrip";
import { DEMO_TRIP_PATH } from "../lib/demo-trip/preview";
import { TravelLink } from "./TravelLink";

export function DemoTripCopy({
  user,
  record,
  reload,
}: {
  user: string;
  record: DemoTemplateRecord;
  reload: () => void;
}) {
  const [attempt, setAttempt] = useState<CloneRequest | null>(() =>
    pendingDemoCopy(user),
  );
  const [start, setStart] = useState(() => attempt?.start ?? day(1));
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const copy = async () => {
    if (pending.current) return;
    if (!start || start < "2000-01-01" || start > "2100-12-28") {
      setFailed("Chọn ngày bắt đầu hợp lệ.");
      return;
    }
    const current = attempt ?? {
      requestId: crypto.randomUUID(),
      start,
      version: record.version,
    };
    pending.current = true;
    setBusy(true);
    setFailed("");
    setAttempt(current);
    rememberDemoCopy(user, current);
    try {
      const id = await cloneDemoTrip(user, current);
      if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))
        throw new Error(
          "Chưa xác nhận được kết quả sao chép. Thử lại cùng yêu cầu.",
        );
      rememberDemoCopy(user, null);
      if (mounted.current) {
        // The new route causes useTravel to fetch and merge the private trip
        // snapshot, without relying on arrival of any realtime signal.
        navigateTravel("/trips/" + id + "/itinerary");
      }
    } catch (error) {
      if (!mounted.current) return;
      setFailed(
        error instanceof Error ? error.message : "Không thể sao chép mẫu.",
      );
      // A known rejected attempt is not a committed write; a rejected stale
      // preview must be reloaded before another copy. Unknown results keep ID.
      if (
        error instanceof DemoRequestError &&
        [400, 401, 403, 404, 409].includes(error.status)
      ) {
        rememberDemoCopy(user, null);
        setAttempt(null);
        if (error.status === 409 || error.status === 404) reload();
      }
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <div>
      <form
        className={styles.copy}
        onSubmit={(e) => {
          e.preventDefault();
          void copy();
        }}
      >
        <label>
          Ngày bắt đầu bản sao
          <input
            type="date"
            value={start}
            min="2000-01-01"
            max="2100-12-28"
            required
            disabled={busy || Boolean(attempt)}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <button type="submit" disabled={busy}>
          <Copy />{" "}
          {busy
            ? "Đang sao chép…"
            : attempt
              ? "Thử lại sao chép"
              : "Sao chép chuyến đi mẫu"}
        </button>
      </form>
      <small>
        Bản sao thuộc về bạn, gồm bạn và 5 thành viên thủ công. Bạn có thể sửa,
        mời bạn bè hoặc xóa bản sao mà không ảnh hưởng mẫu gốc.
      </small>
      {failed && <p role="alert">{failed}</p>}
    </div>
  );
}

export function DemoTripCard({ user, demo }: { user: string; demo: ReturnType<typeof useDemoTrip> }) {
  const { record, failed, reload } = demo;
  const [copyExpanded, setCopyExpanded] = useState(() =>
    Boolean(pendingDemoCopy(user)),
  );
  if (!record)
    return failed ? (
      <section className={styles.card} aria-label="Chuyến đi mẫu">
        <p role="status">{failed}</p>
        <button type="button" className="light" onClick={reload}>
          Tải lại mẫu
        </button>
      </section>
    ) : null;
  const { template } = record;
  const total = template.expenses.reduce((sum, e) => sum + e.amount, 0);
  return (
    <section className={styles.card} aria-label="Chuyến đi mẫu">
      <div className={styles.hero}>
        <div>
          <span className={styles.kicker}>THỬ VI VU TRƯỚC KHI ĐI</span>
          <h2>{template.name}</h2>
          <p>
            Thử lịch trình, chia tiền và quản lý thành viên với dữ liệu minh
            họa.
          </p>
          <div className={styles.facts}>
            <span>
              <MapPin /> {template.place}
            </span>
            <span>
              <CalendarDays /> 4 ngày 3 đêm
            </span>
            <span>
              <Users /> {template.members.length} thành viên
            </span>
            <span>
              <Wallet /> {formatDemoMoney(total)} chi phí mẫu
            </span>
          </div>
        </div>
      </div>
      <div className={styles.body}>
        <p>
          Ngân sách minh họa:{" "}
          <strong>{formatDemoMoney(template.budget)}</strong>.
        </p>
        <TravelLink
          className={"button " + styles.viewLink}
          href={DEMO_TRIP_PATH + "/itinerary"}
        >
          Xem chuyến đi mẫu <ArrowRight />
        </TravelLink>
        <details
          className={styles.quickCopy}
          open={copyExpanded}
          onToggle={(event) => setCopyExpanded(event.currentTarget.open)}
        >
          <summary>Sao chép nhanh</summary>
          <DemoTripCopy
            key={user}
            user={user}
            record={record}
            reload={reload}
          />
        </details>
      </div>
    </section>
  );
}
