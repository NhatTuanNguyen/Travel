"use client";

import { invalidateDemo } from "../../lib/demo-trip/invalidation";

import { memo, useEffect, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { equalShares } from "../../lib/expense-split.mjs";
import { AdminRequestError } from "../../lib/admin/client";
import { useAdminRequest } from "../../lib/admin/session";
import {
  demoDays,
  demoCategories,
  formatDemoMoney,
  type DemoExpense,
  type DemoTemplate,
  type DemoTemplateRecord,
} from "../../lib/demo-trip/model";
import styles from "../../components/DemoTrip.module.css";

const path = "/api/admin/demo-trips";
function DaySelect({
  value,
  change,
}: {
  value: number;
  change: (n: number) => void;
}) {
  return (
    <label>
      Ngày
      <select value={value} onChange={(e) => change(Number(e.target.value))}>
        {demoDays.map((d) => (
          <option key={d} value={d}>
            Ngày {d}
          </option>
        ))}
      </select>
    </label>
  );
}
function MemberSelect({
  label,
  value,
  members,
  change,
}: {
  label: string;
  value: string;
  members: DemoTemplate["members"];
  change: (s: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  );
}
function updatedPerson(
  e: DemoExpense,
  id: string,
  checked: boolean,
): DemoExpense {
  const people = checked ? [...e.people, id] : e.people.filter((p) => p !== id);
  return {
    ...e,
    people,
    shares: e.shares ? equalShares(e.amount, people.length) : null,
  };
}
function newId() {
  return crypto.randomUUID();
}

function AdminDemoTrips() {
  const request = useAdminRequest();
  const [record, setRecord] = useState<DemoTemplateRecord | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reloadRequired, setReloadRequired] = useState(false);

  useEffect(() => {
    let active = true;
    void request<DemoTemplateRecord>(path)
      .then((result) => {
        if (!active) return;
        setRecord(result);
        setError("");
        setReloadRequired(false);
        setNotice("");
      })
      .catch((error) => {
        if (active)
          setError(
            error instanceof Error ? error.message : "Không thể tải mẫu.",
          );
      });
    return () => {
      active = false;
    };
  }, [reload, request]);

  const change = (update: (doc: DemoTemplate) => DemoTemplate) => {
    setRecord((old) =>
      old ? { ...old, template: update(old.template) } : old,
    );
    setNotice("");
  };
  const load = () => {
    if (record && !window.confirm("Tải lại sẽ bỏ thay đổi chưa lưu. Tiếp tục?"))
      return;
    setRecord(null);
    setError("");
    setReload((n) => n + 1);
  };
  async function save() {
    if (!record || busy || reloadRequired) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request<DemoTemplateRecord>(path, {
        method: "PATCH",
        body: JSON.stringify({
          version: record.version,
          enabled: record.enabled,
          template: record.template,
        }),
      });
      setRecord(result);
      invalidateDemo();
      setNotice("Đã lưu chuyến đi mẫu. Bản sao đã tạo không bị thay đổi.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể lưu mẫu.");
      if (
        !(e instanceof AdminRequestError) ||
        e.status >= 500 ||
        e.status === 409
      )
        setReloadRequired(true);
    } finally {
      setBusy(false);
    }
  }
  if (!record)
    return (
      <section className={styles.editorHeading}>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button type="button" onClick={load}>
              Tải lại
            </button>
          </>
        ) : (
          <p role="status">Đang tải…</p>
        )}
      </section>
    );

  const doc = record.template;
  const total = doc.expenses.reduce((n, e) => n + e.amount, 0);
  const partSum = (e: DemoExpense) =>
    (e.shares ?? []).reduce((n, x) => n + x, 0);
  return (
    <form
      className={styles.editor}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onInvalid={(e) => {
        const detail = (e.target as HTMLElement).closest("details");
        if (detail) detail.open = true;
      }}
    >
      <section className={styles.editorHeading}>
        <p>
          Mẫu Đà Lạt dành cho 6 thành viên và 4 ngày. Chỉ sử dụng dữ liệu giả
          lập; tuyệt đối không nhập thông tin riêng tư hoặc giao dịch thật.
        </p>
        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={record.enabled}
            disabled={busy}
            onChange={(e) => {
              setRecord({ ...record, enabled: e.target.checked });
              setNotice("");
            }}
          />
          Hiển thị mẫu cho người dùng
        </label>
        <p>
          Chỉ áp dụng cho mẫu Đà Lạt. Công tắc toàn hệ thống nằm ở Cấu hình. Bản
          sao đã tạo không thay đổi.
        </p>
      </section>
      {typeof record.copies === "number" && (
        <p>
          Bản sao hiện còn: <strong>{record.copies}</strong> (không tính chuyến
          đã xóa).
        </p>
      )}
      <fieldset disabled={busy} className={styles.editorCard}>
        <h2>Thông tin chung</h2>
        <div className={styles.editorGrid}>
          <label>
            Tên chuyến mẫu
            <input
              value={doc.name}
              maxLength={90}
              required
              onChange={(e) => change((d) => ({ ...d, name: e.target.value }))}
            />
          </label>
          <label>
            Điểm đến
            <input
              value={doc.place}
              maxLength={120}
              required
              onChange={(e) => change((d) => ({ ...d, place: e.target.value }))}
            />
          </label>
          <label>
            Ngân sách VND
            <input
              type="number"
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              step={1}
              required
              value={doc.budget}
              onChange={(e) =>
                change((d) => ({ ...d, budget: Number(e.target.value) }))
              }
            />
          </label>
          <label>
            Số ngày
            <input readOnly value="4 ngày 3 đêm" />
          </label>
        </div>
        <p>
          Tổng chi phí: <strong>{formatDemoMoney(total)}</strong>
        </p>
      </fieldset>
      <fieldset disabled={busy} className={styles.editorCard}>
        <h2>Thành viên (6)</h2>
        <p>
          Thành viên đầu tiên sẽ được thay bằng tài khoản người tạo bản sao; 5
          thành viên khác dùng tên giả lập.
        </p>
        <div className={styles.editorGrid}>
          {doc.members.map((m, i) => (
            <label key={m.id}>
              Thành viên {i + 1}
              <input
                value={m.name}
                maxLength={60}
                required
                onChange={(e) =>
                  change((d) => ({
                    ...d,
                    members: d.members.map((x) =>
                      x.id === m.id ? { ...x, name: e.target.value } : x,
                    ),
                  }))
                }
              />
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={busy} className={styles.editorCard}>
        <h2>Lịch trình ({doc.events.length})</h2>
        <p>
          Chọn một hoạt động để chỉnh tên, giờ, ngày tương đối, địa điểm và ghi
          chú.
        </p>
        {doc.events.map((item) => {
          const edit = (fields: Partial<typeof item>) =>
            change((d) => ({
              ...d,
              events: d.events.map((i) =>
                i.id === item.id ? { ...i, ...fields } : i,
              ),
            }));
          return (
            <details key={item.id} className={styles.editorDetails}>
              <summary>
                Ngày {item.day} · {item.time || "Linh hoạt"} ·{" "}
                {item.name || "Hoạt động mới"}
              </summary>
              <div className={styles.editorFields}>
                <div className={styles.editorGrid}>
                  <label>
                    Tên hoạt động
                    <input
                      value={item.name}
                      maxLength={90}
                      required
                      onChange={(e) => edit({ name: e.target.value })}
                    />
                  </label>
                  <DaySelect value={item.day} change={(day) => edit({ day })} />
                  <label>
                    Giờ
                    <input
                      type="time"
                      value={item.time}
                      onChange={(e) => edit({ time: e.target.value })}
                    />
                  </label>
                  <label>
                    Tên địa điểm
                    <input
                      value={item.placeName}
                      maxLength={120}
                      onChange={(e) => edit({ placeName: e.target.value })}
                    />
                  </label>
                  <label>
                    Địa chỉ
                    <input
                      value={item.place}
                      maxLength={200}
                      onChange={(e) => edit({ place: e.target.value })}
                    />
                  </label>
                  <label>
                    Ghi chú
                    <textarea
                      value={item.note}
                      maxLength={2000}
                      onChange={(e) => edit({ note: e.target.value })}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="light"
                  disabled={doc.events.length === 1}
                  onClick={() =>
                    change((d) => ({
                      ...d,
                      events: d.events.filter((i) => i.id !== item.id),
                    }))
                  }
                >
                  <Trash2 /> Xóa hoạt động
                </button>
              </div>
            </details>
          );
        })}
        <button
          type="button"
          className="light"
          disabled={doc.events.length >= 60}
          onClick={() =>
            change((d) => ({
              ...d,
              events: [
                ...d.events,
                {
                  id: newId(),
                  name: "Hoạt động mới",
                  day: 1,
                  time: "",
                  placeName: "",
                  place: "",
                  note: "",
                },
              ],
            }))
          }
        >
          <Plus /> Thêm hoạt động
        </button>
      </fieldset>
      <fieldset disabled={busy} className={styles.editorCard}>
        <h2>Chi phí ({doc.expenses.length})</h2>
        <p>
          Nhập VND nguyên, chọn người trả, người chia. Với chia riêng, tổng các
          phần phải bằng số tiền chi phí.
        </p>
        {doc.expenses.map((item) => {
          const edit = (fields: Partial<DemoExpense>) =>
            change((d) => ({
              ...d,
              expenses: d.expenses.map((i) =>
                i.id === item.id ? { ...i, ...fields } : i,
              ),
            }));
          return (
            <details key={item.id} className={styles.editorDetails}>
              <summary>
                Ngày {item.day} · {item.name || "Chi phí mới"} ·{" "}
                {formatDemoMoney(item.amount)}
              </summary>
              <div className={styles.editorFields}>
                <div className={styles.editorGrid}>
                  <label>
                    Tên chi phí
                    <input
                      value={item.name}
                      maxLength={90}
                      required
                      onChange={(e) => edit({ name: e.target.value })}
                    />
                  </label>
                  <DaySelect value={item.day} change={(day) => edit({ day })} />
                  <label>
                    Số tiền VND
                    <input
                      type="number"
                      value={item.amount}
                      min={1}
                      max={Number.MAX_SAFE_INTEGER}
                      step={1}
                      required
                      onChange={(e) => edit({ amount: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    Loại chi phí
                    <select
                      value={item.category}
                      onChange={(e) => edit({ category: e.target.value })}
                    >
                      {demoCategories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <MemberSelect
                    label="Người trả"
                    value={item.payer}
                    members={doc.members}
                    change={(payer) => edit({ payer })}
                  />
                </div>
                <span>Người chia</span>
                <div className={styles.editorPeople}>
                  {doc.members.map((m) => (
                    <label className={styles.checkbox} key={m.id}>
                      <input
                        type="checkbox"
                        checked={item.people.includes(m.id)}
                        onChange={(e) =>
                          edit(updatedPerson(item, m.id, e.target.checked))
                        }
                      />
                      {m.name}
                    </label>
                  ))}
                </div>
                <label className={styles.checkbox}>
                  <input
                    type="checkbox"
                    checked={Array.isArray(item.shares)}
                    onChange={(e) =>
                      edit({
                        shares: e.target.checked
                          ? equalShares(item.amount, item.people.length)
                          : null,
                      })
                    }
                  />{" "}
                  Chia riêng từng người
                </label>
                {item.shares && (
                  <>
                    <div className={styles.share}>
                      {item.people.map((id, i) => (
                        <label key={id}>
                          {doc.members.find((m) => m.id === id)?.name}
                          <input
                            type="number"
                            value={item.shares?.[i] ?? 0}
                            min={0}
                            max={item.amount}
                            step={1}
                            required
                            onChange={(e) =>
                              edit({
                                shares: item.shares!.map((s, j) =>
                                  j === i ? Number(e.target.value) : s,
                                ),
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <p
                      className={
                        partSum(item) !== item.amount
                          ? styles.negative
                          : styles.inlineMessage
                      }
                    >
                      Đã chia: {formatDemoMoney(partSum(item))} /{" "}
                      {formatDemoMoney(item.amount)}
                    </p>
                  </>
                )}
                <button
                  type="button"
                  className="light"
                  disabled={doc.expenses.length === 1}
                  onClick={() =>
                    change((d) => ({
                      ...d,
                      expenses: d.expenses.filter((i) => i.id !== item.id),
                    }))
                  }
                >
                  <Trash2 /> Xóa chi phí
                </button>
              </div>
            </details>
          );
        })}
        <button
          type="button"
          className="light"
          disabled={doc.expenses.length >= 60}
          onClick={() =>
            change((d) => ({
              ...d,
              expenses: [
                ...d.expenses,
                {
                  id: newId(),
                  name: "Chi phí mới",
                  day: 1,
                  amount: 1000,
                  payer: d.members[0].id,
                  category: "Khác",
                  people: d.members.map((m) => m.id),
                  shares: null,
                },
              ],
            }))
          }
        >
          <Plus /> Thêm chi phí
        </button>
      </fieldset>
      <fieldset disabled={busy} className={styles.editorCard}>
        <h2>Thanh toán minh họa ({doc.payments.length})</h2>
        <p>
          Khoản thanh toán phải giảm số dư nợ đang tồn tại. Nếu sửa chi phí,
          kiểm tra hoặc xóa khoản đã ghi nhận trước khi lưu.
        </p>
        {doc.payments.map((item, i) => {
          const edit = (fields: Partial<typeof item>) =>
            change((d) => ({
              ...d,
              payments: d.payments.map((p, j) =>
                i === j ? { ...p, ...fields } : p,
              ),
            }));
          return (
            <details key={i} className={styles.editorDetails}>
              <summary>
                {doc.members.find((m) => m.id === item.from)?.name} →{" "}
                {doc.members.find((m) => m.id === item.to)?.name} ·{" "}
                {formatDemoMoney(item.amount)}
              </summary>
              <div className={styles.editorFields}>
                <div className={styles.editorGrid}>
                  <MemberSelect
                    label="Người chuyển"
                    value={item.from}
                    members={doc.members}
                    change={(from) => edit({ from })}
                  />
                  <MemberSelect
                    label="Người nhận"
                    value={item.to}
                    members={doc.members}
                    change={(to) => edit({ to })}
                  />
                  <label>
                    Số tiền VND
                    <input
                      type="number"
                      value={item.amount}
                      min={1}
                      step={1}
                      max={Number.MAX_SAFE_INTEGER}
                      required
                      onChange={(e) => edit({ amount: Number(e.target.value) })}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="light"
                  onClick={() =>
                    change((d) => ({
                      ...d,
                      payments: d.payments.filter((_, j) => j !== i),
                    }))
                  }
                >
                  <Trash2 /> Xóa thanh toán mẫu
                </button>
              </div>
            </details>
          );
        })}
        <button
          type="button"
          className="light"
          disabled={doc.payments.length >= 60}
          onClick={() =>
            change((d) => ({
              ...d,
              payments: [
                ...d.payments,
                { from: d.members[1].id, to: d.members[0].id, amount: 1000 },
              ],
            }))
          }
        >
          <Plus /> Thêm thanh toán mẫu
        </button>
      </fieldset>
      <div className={styles.stickySave}>
        <button type="submit" disabled={busy || reloadRequired}>
          <Save /> {busy ? "Đang lưu…" : "Lưu chuyến đi mẫu"}
        </button>
        <button type="button" className="light" disabled={busy} onClick={load}>
          Tải lại dữ liệu
        </button>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </form>
  );
}

export default memo(AdminDemoTrips);
