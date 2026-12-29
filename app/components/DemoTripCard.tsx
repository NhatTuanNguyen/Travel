"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Copy, MapPin, Users, Wallet } from "lucide-react";
import { day } from "../model";
import {
  cloneDemoTrip,
  DemoRequestError,
  getDemoTrip,
  pendingDemoCopy,
  rememberDemoCopy,
} from "../lib/demo-trip/client";
import {
  demoDays,
  formatDemoMoney,
  type CloneRequest,
  type DemoTemplateRecord,
} from "../lib/demo-trip/model";
import styles from "./DemoTrip.module.css";

export function DemoTripCard({ user }: { user: string }) {
  const router = useRouter();
  const [record, setRecord] = useState<DemoTemplateRecord | null>(null);
  const [start, setStart] = useState(() => day(1));
  const [failed, setFailed] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState<CloneRequest | null>(null);
  const pending = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    void getDemoTrip(user)
      .then((value) => {
        if (!active) return;
        setRecord(value);
        const saved = pendingDemoCopy(user);
        if (saved) {
          setAttempt(saved);
          setStart(saved.start);
        }
        setFailed("");
      })
      .catch((e) => {
        if (active)
          setFailed(e instanceof Error ? e.message : "Không thể tải mẫu.");
      });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [user, loadAttempt]);

  const copy = async () => {
    if (!record || pending.current) return;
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
        router.push("/trips/" + id + "/itinerary");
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
        if (error.status === 409 || error.status === 404)
          setLoadAttempt((n) => n + 1);
      }
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  if (!record)
    return failed ? (
      <section className={styles.card} aria-label="Chuyến đi mẫu">
        <p role="status">{failed}</p>
        <button
          type="button"
          className="light"
          onClick={() => setLoadAttempt((n) => n + 1)}
        >
          Tải lại mẫu
        </button>
      </section>
    ) : null;

  const { template } = record;
  const total = template.expenses.reduce((sum, e) => sum + e.amount, 0);
  const memberName = (id: string) =>
    template.members.find((m) => m.id === id)?.name ?? "Thành viên";
  return (
    <section className={styles.card} aria-label="Chuyến đi mẫu">
      <div className={styles.hero}>
        <div>
          <span className={styles.kicker}>THỬ VI VU TRƯỚC KHI ĐI</span>
          <h2>{template.name}</h2>
          <p>
            Khám phá lịch trình, chia chi phí, thành viên và thanh toán với dữ
            liệu giả lập.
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
          Ngân sách tham khảo:{" "}
          <strong>{formatDemoMoney(template.budget)}</strong>. Giá tiền, người
          tham gia và thanh toán đều là dữ liệu minh họa, không phải giao dịch
          thực tế.
        </p>
        <details className={styles.preview}>
          <summary>Xem lịch trình và chi phí mẫu</summary>
          <div className={styles.previewColumns}>
            <div>
              <h3>Lịch trình</h3>
              {demoDays.map((d) => (
                <div key={d} className={styles.day}>
                  <strong>Ngày {d}</strong>
                  <ul>
                    {template.events
                      .filter((e) => e.day === d)
                      .sort((a, b) => a.time.localeCompare(b.time))
                      .map((e) => (
                        <li key={e.id}>
                          <b>{e.time || "Linh hoạt"}</b> · {e.name}
                          <small>
                            {[e.placeName, e.place].filter(Boolean).join(" · ")}
                          </small>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
            <div>
              <h3>Chi phí và chia tiền</h3>
              <ul className={styles.costs}>
                {template.expenses.map((e) => (
                  <li key={e.id}>
                    <span>
                      {e.name}
                      <small>
                        {memberName(e.payer)} trả · {e.people.length} người
                        {e.shares ? " · Chia riêng" : " · Chia đều"}
                      </small>
                    </span>
                    <b>{formatDemoMoney(e.amount)}</b>
                  </li>
                ))}
              </ul>
              <h3>Thanh toán minh họa</h3>
              {template.payments.length ? (
                <ul>
                  {template.payments.map((p, i) => (
                    <li key={i}>
                      {memberName(p.from)} → {memberName(p.to)}:{" "}
                      {formatDemoMoney(p.amount)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Chưa có thanh toán.</p>
              )}
            </div>
          </div>
        </details>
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
          Bản sao thuộc về bạn, gồm bạn và 5 thành viên thủ công. Bạn có thể
          sửa, mời bạn bè hoặc xóa bản sao mà không ảnh hưởng mẫu gốc.
        </small>
        {failed && <p role="alert">{failed}</p>}
      </div>
    </section>
  );
}
