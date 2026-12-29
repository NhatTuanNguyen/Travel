"use client";

import { invalidateFeedback } from "../../lib/demo-trip/invalidation";

import { memo, useEffect, useState, useRef } from "react";
import { RefreshCw, Search, Save } from "lucide-react";
import { useAdminRequest } from "../../lib/admin/session";
import { FeedbackCard } from "../../lib/feedback/FeedbackCard";
import {
  feedbackCategories,
  feedbackStatuses,
  isFeedbackItem,
  isFeedbackList,
  MAX_OFFSET,
  PAGE_SIZE,
  type FeedbackItem,
  type FeedbackStatus,
  type FeedbackList,
} from "../../lib/feedback/model";
import styles from "../../lib/feedback/Feedback.module.css";

type Filter = { q: string; status: string; category: string };
const defaultFilter: Filter = { q: "", status: "", category: "" };

function StatusEditor({
  item,
  applied,
}: {
  item: FeedbackItem;
  applied: () => void;
}) {
  const request = useAdminRequest();
  const [status, setStatus] = useState(item.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  async function save() {
    if (saving.current || status === item.status) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await request<unknown>("/api/admin/feedback", {
        method: "PATCH",
        body: JSON.stringify({
          id: item.id,
          status,
          expectedStatus: item.status,
        }),
      });
      if (!isFeedbackItem(result))
        throw Error("Dữ liệu không hợp lệ; hãy tải lại trước khi sửa.");
      applied();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Chưa xác nhận được kết quả. Hãy tải lại.",
      );
    } finally {
      setBusy(false);
      saving.current = false;
    }
  }
  return (
    <div className={styles.editor}>
      <div className={styles.editorControls}>
        <label>
          Cập nhật trạng thái
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as FeedbackStatus)
            }
            disabled={busy}
          >
            {Object.entries(feedbackStatuses).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy || status === item.status}
          onClick={() => {
            void save();
          }}
        >
          <Save aria-hidden="true" /> {busy ? "Đang lưu…" : "Lưu trạng thái"}
        </button>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}

function FeedbackPanel() {
  const request = useAdminRequest();
  const [draft, setDraft] = useState<Filter>(defaultFilter);
  const [filter, setFilter] = useState<Filter>(defaultFilter);
  const [list, setList] = useState<FeedbackList | null>(null);
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({
      ...filter,
      offset: String(offset),
      limit: String(PAGE_SIZE),
    });
    void request<unknown>("/api/admin/feedback?" + query)
      .then((data) => {
        if (!active) return;
        if (!isFeedbackList(data))
          throw new Error("Dữ liệu góp ý không hợp lệ.");
        setList(data);
        setError("");
      })
      .catch((failure) => {
        if (active)
          setError(
            failure instanceof Error ? failure.message : "Không thể tải góp ý.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, offset, reload, request]);
  const refresh = (nextOffset = offset) => {
    setError("");
    setLoading(true);
    setOffset(nextOffset);
    setReload((value) => value + 1);
  };
  return (
    <div className={styles.adminPage}>
      <section className={styles.panel} aria-busy={loading}>
        <form
          className={styles.filterForm}
          onSubmit={(event) => {
            event.preventDefault();
            setNotice("");
            setFilter({ ...draft, q: draft.q.trim() });
            refresh(0);
          }}
        >
          <label>
            Tìm kiếm
            <input
              type="search"
              maxLength={120}
              value={draft.q}
              placeholder="Tiêu đề, nội dung, ID người gửi"
              onChange={(event) =>
                setDraft({ ...draft, q: event.target.value })
              }
            />
          </label>
          <label>
            Loại góp ý
            <select
              value={draft.category}
              onChange={(event) =>
                setDraft({ ...draft, category: event.target.value })
              }
            >
              <option value="">Tất cả loại</option>
              {Object.entries(feedbackCategories).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Trạng thái
            <select
              value={draft.status}
              onChange={(event) =>
                setDraft({ ...draft, status: event.target.value })
              }
            >
              <option value="">Tất cả trạng thái</option>
              {Object.entries(feedbackStatuses).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button disabled={loading}>
            <Search aria-hidden="true" /> Lọc & tìm
          </button>
        </form>
        <div className={styles.toolbar}>
          <h2>{list ? list.total + " góp ý" : "Danh sách góp ý"}</h2>
          <button
            className="light"
            type="button"
            disabled={loading}
            onClick={() => refresh()}
          >
            <RefreshCw aria-hidden="true" /> Tải lại
          </button>
        </div>
        {notice && (
          <p role="status" className={styles.success}>
            {notice}
          </p>
        )}
        {loading && <p role="status">Đang tải góp ý…</p>}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        {!loading && !error && list?.items.length === 0 && (
          <p className={styles.empty}>Không tìm thấy góp ý phù hợp.</p>
        )}
        {!loading && !error && list && (
          <div className={styles.list}>
            {list.items.map((item) => (
              <FeedbackCard key={item.id + ":" + item.status} item={item}>
                <StatusEditor
                  item={item}
                  applied={() => {
                    invalidateFeedback();
                    setNotice("Đã cập nhật trạng thái góp ý.");
                    refresh();
                  }}
                />
              </FeedbackCard>
            ))}
          </div>
        )}
        {list && !error && (offset > 0 || list.total > PAGE_SIZE) && (
          <div className={styles.pagination}>
            <button
              className="light"
              type="button"
              disabled={loading || !offset}
              onClick={() => refresh(Math.max(0, offset - PAGE_SIZE))}
            >
              Trang trước
            </button>
            <span>Trang {Math.floor(offset / PAGE_SIZE) + 1}</span>
            <button
              className="light"
              type="button"
              disabled={
                loading ||
                offset + PAGE_SIZE >= list.total ||
                offset + PAGE_SIZE > MAX_OFFSET
              }
              onClick={() => refresh(offset + PAGE_SIZE)}
            >
              Trang sau
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

export const AdminFeedback = memo(FeedbackPanel);
