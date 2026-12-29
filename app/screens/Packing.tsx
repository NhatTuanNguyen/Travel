import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ListChecks,
  Plus,
  Trash2,
  RotateCcw,
} from "lucide-react";
import { db } from "../lib/supabase/browser";
import {
  getPacking,
  PackingWriteUncertainError,
  savePacking,
} from "../lib/packing/client";
import {
  packingCategories,
  packingSuggestions,
  type PackingItem,
  type PackingCategory,
  type PackingAction,
} from "../lib/packing/model";

export function Packing({
  tripId,
  userId,
  place,
}: {
  tripId: string;
  userId: string;
  place: string;
}) {
  const [items, setItems] = useState<PackingItem[]>([]),
    [loading, setLoading] = useState(true),
    [loaded, setLoaded] = useState(false),
    [loadError, setLoadError] = useState(""),
    [needsReload, setNeedsReload] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [filter, setFilter] = useState<"all" | "todo">("all");
  const pending = useRef(false),
    uncertainWrite = useRef(false),
    mounted = useRef(true),
    requestEpoch = useRef(0),
    retryLoad = useRef<(() => void) | null>(null);
  // A lost write response may still mean the add was committed. Keep its
  // identity until a fresh authoritative read can reconcile the user's draft.
  const pendingAdd = useRef<{ id: string; form: HTMLFormElement } | null>(null);
  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    let loadedOnce = false;
    async function refresh() {
      if (pending.current) return;
      const epoch = ++requestEpoch.current;
      try {
        const result = await getPacking(tripId, userId);
        if (!cancelled && epoch === requestEpoch.current) {
          loadedOnce = true;
          setLoaded(true);
          setItems(result);
          setLoadError("");
          if (uncertainWrite.current) {
            const draft = pendingAdd.current;
            if (draft && result.some((item) => item.id === draft.id))
              draft.form.reset();
            pendingAdd.current = null;
            uncertainWrite.current = false;
            setNeedsReload(false);
            setError("");
          }
        }
      } catch (e) {
        if (!cancelled && epoch === requestEpoch.current)
          setLoadError(
            e instanceof Error ? e.message : "Không tải được checklist.",
          );
      } finally {
        if (!cancelled && epoch === requestEpoch.current) setLoading(false);
      }
    }
    const retry = () => {
      if (pending.current) return;
      if (!loadedOnce || uncertainWrite.current) setLoading(true);
      setLoadError("");
      void refresh();
    };
    retryLoad.current = retry;
    void refresh();
    window.addEventListener("focus", retry);
    return () => {
      // Each refresh also checks this effect-local cancellation flag.
      cancelled = true;
      mounted.current = false;
      retryLoad.current = null;
      window.removeEventListener("focus", retry);
    };
  }, [tripId, userId]);
  async function change(action: PackingAction) {
    if (!loaded || pending.current || uncertainWrite.current) return false;
    pending.current = true;
    requestEpoch.current++;
    setBusy(true);
    setError("");
    try {
      const updated = await savePacking(tripId, userId, action);
      if (mounted.current) {
        setItems(updated);
        setLoadError("");
      }
      return true;
    } catch (e) {
      if (mounted.current) {
        if (e instanceof PackingWriteUncertainError) {
          uncertainWrite.current = true;
          setNeedsReload(true);
        }
        setError(e instanceof Error ? e.message : "Không thể lưu.");
      }
      return false;
    } finally {
      pending.current = false;
      if (mounted.current) {
        setBusy(false);
        setLoading(false);
      }
    }
  }
  const done = items.filter((item) => item.done).length;
  const suggestions = packingSuggestions(place);
  const missingSuggestions = suggestions.filter(
    (s) =>
      !items.some(
        (i) =>
          i.category === s.category &&
          i.label.toLocaleLowerCase("vi") === s.label.toLocaleLowerCase("vi"),
      ),
  );
  return (
    <section className="packing-panel">
      <div className="packing-heading">
        <div>
          <h2>
            <ListChecks /> Checklist hành lý
          </h2>
          <p>
            {db
              ? "Riêng tư · đồng bộ giữa các thiết bị của bạn"
              : "Riêng tư · lưu trên thiết bị này"}
          </p>
        </div>
      </div>
      {loadError && (
        <div role="alert">
          <p>{loadError}</p>
          {loaded && <p>Danh sách đã tải trước đó vẫn được giữ lại.</p>}
          <button
            type="button"
            className="light"
            disabled={busy || loading}
            onClick={() => retryLoad.current?.()}
          >
            Thử tải lại
          </button>
        </div>
      )}
      {!loaded ? (
        loading ? (
          <p className="feature-loading" role="status" aria-busy="true">
            Đang tải checklist…
          </p>
        ) : null
      ) : (
        <>
          <div className="packing-progress">
            <div className="bar">
              <strong>
                {done}/{items.length} mục đã chuẩn bị
              </strong>
              <span>
                {items.length ? Math.round((done / items.length) * 100) : 0}%
              </span>
            </div>
            <progress
              value={done}
              max={Math.max(1, items.length)}
              aria-label="Tiến độ chuẩn bị hành lý"
            />
            {!!items.length && done === items.length && (
              <p>
                <CheckCircle2 /> Sẵn sàng lên đường!
              </p>
            )}
          </div>
          {error && (
            <div role="alert">
              <p>{error}</p>
              {needsReload && !loadError && (
                <button
                  type="button"
                  className="light"
                  disabled={loading || busy}
                  onClick={() => retryLoad.current?.()}
                >
                  Thử tải lại
                </button>
              )}
            </div>
          )}
          <div className="packing-actions">
            <button
              disabled={
                loading || busy || needsReload || !missingSuggestions.length
              }
              onClick={() =>
                void change({
                  op: "add",
                  items: missingSuggestions.map((i) => ({
                    ...i,
                    id: crypto.randomUUID(),
                  })),
                })
              }
            >
              <Plus />
              {missingSuggestions.length
                ? "Thêm gợi ý theo điểm đến"
                : "Đã thêm gợi ý theo điểm đến"}
            </button>
            {done > 0 && (
              <button
                className="light"
                disabled={busy || needsReload}
                onClick={() => {
                  if (confirm("Bỏ đánh dấu tất cả mục?"))
                    void change({ op: "reset" });
                }}
              >
                <RotateCcw />
                Bỏ đánh dấu
              </button>
            )}
          </div>
          <form
            className="packing-add"
            aria-busy={busy}
            onSubmit={(e) => {
              e.preventDefault();
              if (busy || loading || needsReload || pending.current) return;
              const form = e.currentTarget;
              const data = new FormData(form);
              const label = String(data.get("label") ?? "").trim();
              if (!label) return;
              const draft = { id: crypto.randomUUID(), form };
              pendingAdd.current = draft;
              void change({
                op: "add",
                items: [
                  {
                    id: draft.id,
                    label,
                    category: String(data.get("category")) as PackingCategory,
                  },
                ],
              }).then((ok) => {
                if (ok) form.reset();
                if (!uncertainWrite.current && pendingAdd.current === draft)
                  pendingAdd.current = null;
              });
            }}
          >
            <label>
              Tên món đồ
              <input
                name="label"
                disabled={loading || busy || needsReload}
                required
                maxLength={120}
                placeholder="Ví dụ: kính râm"
              />
            </label>
            <label>
              Nhóm
              <select
                name="category"
                defaultValue="other"
                disabled={loading || busy || needsReload}
              >
                {Object.entries(packingCategories).map(([key, value]) => (
                  <option key={key} value={key}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <button disabled={loading || busy || needsReload}>Thêm</button>
          </form>
          <div className="packing-filter">
            <button
              className={filter === "all" ? "" : "light"}
              aria-pressed={filter === "all"}
              onClick={() => setFilter("all")}
            >
              Tất cả
            </button>
            <button
              className={filter === "todo" ? "" : "light"}
              aria-pressed={filter === "todo"}
              onClick={() => setFilter("todo")}
            >
              Còn thiếu ({items.length - done})
            </button>
          </div>
          {!items.length && (
            <p>Thêm mẫu gợi ý hoặc tạo danh sách của riêng bạn.</p>
          )}
          {Object.entries(packingCategories).map(([category, title]) => {
            const group = items
              .filter(
                (i) => i.category === category && (filter === "all" || !i.done),
              )
              .sort((a, b) => Number(a.done) - Number(b.done));
            return (
              group.length > 0 && (
                <div className="packing-group" key={category}>
                  <h3>{title}</h3>
                  {group.map((item) => (
                    <div
                      className={"packing-item" + (item.done ? " packed" : "")}
                      key={item.id}
                    >
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={item.done}
                          disabled={busy || needsReload}
                          onChange={(e) =>
                            void change({
                              op: "toggle",
                              id: item.id,
                              done: e.target.checked,
                            })
                          }
                        />
                        {item.label}
                      </label>
                      <button
                        className="light"
                        aria-label={"Xóa " + item.label}
                        disabled={busy || needsReload}
                        onClick={() =>
                          void change({ op: "remove", id: item.id })
                        }
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                </div>
              )
            );
          })}
        </>
      )}
    </section>
  );
}
