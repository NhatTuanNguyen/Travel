"use client";

import { TravelLink as Link } from "../components/TravelLink";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Send, RefreshCw, MessageSquarePlus, ShieldCheck } from "lucide-react";
import { FeedbackCard, categoryIcons } from "../lib/feedback/FeedbackCard";
import {
  draftError, feedbackCategories, isFeedbackItem, isUserFeedbackList,
  MAX_OFFSET, PAGE_SIZE, type FeedbackCategory, type UserFeedbackList,
} from "../lib/feedback/model";
import { feedbackFetch, FeedbackRequestError } from "../lib/feedback/client";
import styles from "../lib/feedback/Feedback.module.css";
import { FEEDBACK_CHANGED } from "../lib/demo-trip/invalidation";

export function UserFeedback({ configured, accountId, visible }: { configured: boolean; accountId: string; visible: boolean }) {
  const [sessionChanged, setSessionChanged] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [reportError, setReportError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<UserFeedbackList | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [loading, setLoading] = useState(configured);
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const pending = useRef<{ key: string; requestId: string } | null>(null);
  const busy = useRef(false);
  const lastRead = useRef(0);
  const reading = useRef(false);

  const clearSensitive = useCallback(() => {
    pending.current = null;
    setSessionChanged(true);
    setHistory(null);
    setTitle("");
    setMessage("");
    setNotice("");
    setReportError("");
  }, []);

  useEffect(() => {
    if (!configured || sessionChanged || !accountId) return;
    let active = true;
    reading.current = true;
    void feedbackFetch<unknown>(accountId, "?" + new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) }))
      .then((data) => {
        if (!active) return;
        if (!isUserFeedbackList(data)) throw new Error("Dữ liệu góp ý không hợp lệ.");
        setHistory(data);
        lastRead.current = Date.now();
        setHistoryError("");
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof FeedbackRequestError && error.status === 401) clearSensitive();
        else setHistoryError(error instanceof Error ? error.message : "Không thể tải góp ý.");
      })
      .finally(() => { if (active) { reading.current = false; setLoading(false); } });
    return () => { active = false; reading.current = false; };
  }, [configured, accountId, offset, reload, sessionChanged, clearSensitive]);

  const refresh = (nextOffset = offset) => {
    setLoading(true);
    setHistoryError("");
    setOffset(nextOffset);
    setReload((value) => value + 1);
  };
  useEffect(() => {
    const invalidate = () => { setLoading(true); setReload((value) => value + 1); };
    window.addEventListener(FEEDBACK_CHANGED, invalidate);
    return () => window.removeEventListener(FEEDBACK_CHANGED, invalidate);
  }, []);
  useEffect(() => {
    if (!configured || !visible || sessionChanged) return;
    const refreshStale = () => {
      if (document.visibilityState === "hidden" || busy.current || reading.current ||
          Date.now() - lastRead.current < 120_000 || !lastRead.current) return;
      setReload(value => value + 1);
    };
    refreshStale();
    const timer = window.setInterval(refreshStale, 120_000);
    window.addEventListener("focus", refreshStale);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refreshStale);
    };
  }, [configured, visible, sessionChanged]);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accountId || sessionChanged || busy.current || !history?.enabled || loading || historyError) return;
    setNotice("");
    const draft = { category, title: title.trim(), message: message.trim() };
    const issue = draftError(draft);
    if (issue) { setReportError(issue); return; }
    // The same in-memory request id is reused after an uncertain response;
    // a different draft is a genuinely new submission.
    const key = JSON.stringify(draft);
    if (pending.current?.key !== key) pending.current = { key, requestId: crypto.randomUUID() };
    busy.current = true;
    setSaving(true);
    setReportError("");
    try {
      const result = await feedbackFetch<unknown>(accountId, "", {
        method: "POST",
        body: JSON.stringify({ ...draft, requestId: pending.current.requestId }),
      });
      if (!isFeedbackItem(result)) throw new Error("Phản hồi không hợp lệ.");
      pending.current = null;
      setTitle("");
      setMessage("");
      setNotice("Cảm ơn bạn! Góp ý đã được gửi và sẽ được xem xét.");
      refresh(0);
    } catch (error) {
      if (error instanceof FeedbackRequestError && error.status === 401) { clearSensitive(); return; }
      setReportError(error instanceof FeedbackRequestError
        ? error.message
        : "Chưa xác nhận được kết quả. Hãy giữ nguyên nội dung rồi thử lại; ViVu sẽ không gửi trùng.");
      if (error instanceof FeedbackRequestError && error.status === 409) refresh();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  if (sessionChanged) return <main className={styles.page}>
    <p role="status">Phiên đăng nhập đã thay đổi. Vui lòng tải lại để xác nhận tài khoản.</p>
    <button type="button" onClick={() => location.reload()}>Tải lại</button>
  </main>;

  return (
    <main className={styles.page}>
      <Link prefetch={false} href="/trips" className={styles.back}><ArrowLeft /> Tất cả chuyến đi</Link>
      <header className={styles.header}>
        <span className={styles.eyebrow}><MessageSquarePlus /> Cùng cải thiện ViVu</span>
        <h1>Góp ý cho ViVu</h1>
        <p>Gặp lỗi, có ý tưởng mới hay muốn ứng dụng dễ dùng hơn? Mình rất muốn nghe từ bạn.</p>
      </header>
      {!configured ? (
        <div className={styles.panel}><p>Tính năng góp ý cần đăng nhập và kết nối Supabase. Hãy dùng ViVu trực tuyến để gửi góp ý.</p></div>
      ) : (
        <div className={styles.columns}>
          <section className={styles.panel} aria-labelledby="feedback-form">
            <h2 id="feedback-form">Gửi góp ý</h2>
            <p>Chọn loại, mô tả vấn đề và điều bạn mong muốn.</p>
            {!history?.enabled && !loading && !historyError ? (
              <p role="status" className={styles.notice}>Tính năng gửi góp ý đang tạm ngừng. Bạn vẫn xem được góp ý đã gửi.</p>
            ) : null}
            <form className={styles.form} onSubmit={(event) => { void submit(event); }}>
              <fieldset className={styles.options} disabled={saving || loading || !history?.enabled || !!historyError}>
                <legend>Loại góp ý</legend>
                <div className={styles.optionList}>
                  {(Object.keys(feedbackCategories) as FeedbackCategory[]).map((value) => {
                    const Icon = categoryIcons[value];
                    return (
                      <label key={value} data-selected={category === value}>
                        <input type="radio" name="category" value={value} checked={category === value}
                          onChange={() => setCategory(value)} />
                        <Icon aria-hidden="true" size={18} /> {feedbackCategories[value]}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <label>
                Tiêu đề
                <input name="title" required minLength={4} maxLength={120} value={title}
                  disabled={saving || loading || !history?.enabled || !!historyError}
                  placeholder="Ví dụ: Không mở được bản đồ"
                  onChange={(event) => setTitle(event.target.value)} />
                <span className={styles.counter} aria-hidden="true">{title.length}/120</span>
              </label>
              <label>
                Nội dung góp ý
                <textarea name="message" required minLength={10} maxLength={2000} value={message}
                  disabled={saving || loading || !history?.enabled || !!historyError}
                  placeholder="Bạn đã làm gì? Điều gì chưa ổn hoặc cần cải thiện?"
                  onChange={(event) => setMessage(event.target.value)} />
                <span className={styles.counter} aria-hidden="true">{message.length}/2.000</span>
              </label>
              <div className={styles.privateNote}><ShieldCheck aria-hidden="true" size={16} /> Chỉ bạn và quản trị viên được xem góp ý. Không gửi mật khẩu, mã OTP, thông tin thanh toán hoặc dữ liệu riêng tư của người khác.</div>
              <button disabled={saving || loading || !history?.enabled || !!historyError}>
                <Send aria-hidden="true" /> {saving ? "Đang gửi…" : "Gửi góp ý"}
              </button>
              {reportError && <p className={styles.error} role="alert">{reportError}</p>}
              {notice && <p className={styles.success} role="status">{notice}</p>}
            </form>
          </section>
          <section className={styles.panel} aria-labelledby="feedback-history" aria-busy={loading}>
            <div className={styles.toolbar}>
              <h2 id="feedback-history">Góp ý của bạn{history ? " (" + history.total + ")" : ""}</h2>
              <button type="button" className="light" onClick={() => refresh()} disabled={loading || saving}><RefreshCw aria-hidden="true" /> Tải lại</button>
            </div>
            {loading && <p role="status">Đang tải góp ý…</p>}
            {historyError && <p role="alert" className={styles.error}>{historyError}</p>}
            {!loading && !historyError && history?.items.length === 0 &&
              <p className={styles.empty}>Chưa có góp ý trên trang này.</p>}
            {!loading && !historyError && history && (
              <div className={styles.list}>
                {history.items.map((item) => <FeedbackCard key={item.id} item={item} />)}
              </div>
            )}
            {history && !historyError && (offset > 0 || history.total > PAGE_SIZE) && (
              <div className={styles.pagination}>
                <button type="button" className="light" disabled={loading || saving || offset === 0}
                  onClick={() => refresh(Math.max(offset - PAGE_SIZE, 0))}>Trang trước</button>
                <span>Trang {Math.floor(offset / PAGE_SIZE) + 1}</span>
                <button type="button" className="light" disabled={loading || saving || offset + PAGE_SIZE >= history.total || offset + PAGE_SIZE > MAX_OFFSET}
                  onClick={() => refresh(offset + PAGE_SIZE)}>Trang sau</button>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
