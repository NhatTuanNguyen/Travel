import { useMemo, useState } from "react";
import {
  ReceiptText,
  CheckCircle2,
  Pencil,
  CalendarDays,
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
} from "lucide-react";
import styles from "./Expenses.module.css";
import { Spending, categories } from "../components/Spending";
import {
  ExpenseCategoryIcon,
  ExpenseCategorySelect,
} from "../components/ExpenseCategoryIcon";
import { expenseCategoryGroup } from "../lib/spending";
import { matchesSearch } from "../lib/search";
import { balances, memberFinances, type Trip } from "../model";
import { expenseShares } from "../lib/expense-split.mjs";
import { date, money } from "../lib/trips";
import type { Run, Save } from "../hooks/useTravel";
import type { Open } from "../forms/dialog";

export function Expenses({
  trip: t,
  user,
  open,
  run,
  save,
  busy,
  readOnly = false,
}: {
  trip: Trip;
  user: string;
  open: Open;
  run: Run;
  save: Save;
  busy: boolean;
  readOnly?: boolean;
}) {
  const owner = !readOnly && t.owner === user;
  const { finances, debts, membersById } = useMemo(() => {
    const finances = memberFinances(t);
    return {
      finances,
      debts: balances(t, finances),
      membersById: new Map(t.members.map((m) => [m.id, m])),
    };
  }, [t]);
  const person = (uid: string) => membersById.get(uid)?.name ?? "Thành viên";
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState("all");
  const filtered = useMemo(() => {
    const name = (uid: string) => membersById.get(uid)?.name ?? "Thành viên";
    return t.expenses
      .filter((e) => {
        const group = expenseCategoryGroup(e.category);
        if (category !== "all" && group !== category) return false;
        return (
          !query.trim() ||
          matchesSearch(
            query,
            e.name,
            e.category ?? "Khác",
            group,
            e.date,
            date(e.date),
            name(e.payer),
            ...e.people.map(name),
          )
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [category, membersById, query, t.expenses]);
  const hasFinancialHistory = !!(t.expenses.length || t.payments.length);
  return (
    <div className="expenses-page">
      <Spending trip={t} />
      {hasFinancialHistory && (
        <div className="screen-group">
          <h2>Chi tiêu từng thành viên</h2>
          <p className={styles.helper}>
            Số dư sau khi tính các khoản chi và khoản đã chuyển.
          </p>
          <div className={"expense-member-summary " + styles.memberSummary}>
            {finances.map((f) => (
              <section
                className={"expense-member-card " + styles.memberCard}
                key={f.id}
              >
                <h3>
                  {person(f.id)}
                  {f.id === user ? " (Bạn)" : ""}
                  {membersById.get(f.id)?.removed ? " (đã rời)" : ""}
                </h3>
                <dl>
                  <div className={styles.netRow}>
                    <dt
                      className={
                        f.net < BigInt(0)
                          ? "expense-net-debt"
                          : f.net > BigInt(0)
                            ? "expense-net-credit"
                            : ""
                      }
                    >
                      {f.net < BigInt(0) ? (
                        <ArrowUpRight aria-hidden="true" />
                      ) : f.net > BigInt(0) ? (
                        <ArrowDownLeft aria-hidden="true" />
                      ) : (
                        <CheckCircle2 aria-hidden="true" />
                      )}
                      {f.net < BigInt(0)
                        ? "Cần trả"
                        : f.net > BigInt(0)
                          ? "Cần được nhận"
                          : "Đã cân bằng"}
                    </dt>
                    <dd
                      className={
                        f.net < BigInt(0)
                          ? styles.debit
                          : f.net > BigInt(0)
                            ? styles.credit
                            : styles.neutral
                      }
                    >
                      {money(f.net < BigInt(0) ? -f.net : f.net)}
                    </dd>
                  </div>
                  <div>
                    <dt>Đã trả khoản chi</dt>
                    <dd>{money(f.paid)}</dd>
                  </div>
                  <div>
                    <dt>Phần chi của mình</dt>
                    <dd>{money(f.share)}</dd>
                  </div>
                  <div>
                    <dt>Đã chuyển</dt>
                    <dd>{money(f.sent)}</dd>
                  </div>
                  <div>
                    <dt>Đã nhận</dt>
                    <dd>{money(f.received)}</dd>
                  </div>
                </dl>
              </section>
            ))}
          </div>
        </div>
      )}
      {hasFinancialHistory && t.members.length > 1 && (
        <div className="screen-group">
          <h2>Cần thanh toán</h2>
          {!!debts.length && (
            <p>
              {readOnly
                ? "Đây là các khoản chuyển tiền còn lại trong ví dụ minh họa."
                : "Gợi ý giảm số lần chuyển tiền. Chỉ xác nhận sau khi thực sự chuyển khoản."}
            </p>
          )}
          {!debts.length && (
            <div className="positive-state">
              <CheckCircle2 /> Đã cân bằng chi phí.
            </div>
          )}
          <div className="entry-list">
            {debts.map((p, index) => (
              <section
                className="debt-row"
                key={p.from + ":" + p.to + ":" + index}
              >
                <strong>
                  {person(p.from)} → {person(p.to)} · {money(p.amount)}
                </strong>
                {!readOnly && (owner || p.from === user) && (
                  <button
                    className="light"
                    disabled={busy}
                    onClick={() =>
                      confirm(
                        "Xác nhận " +
                          person(p.from) +
                          " đã chuyển " +
                          money(p.amount) +
                          " cho " +
                          person(p.to) +
                          "?",
                      ) &&
                      run(() => save({ ...t, payments: [...t.payments, p] }))
                    }
                  >
                    {busy ? "Đang lưu…" : "Đã chuyển"}
                  </button>
                )}
              </section>
            ))}
          </div>
        </div>
      )}
      {t.payments.length > 0 && (
        <div className="screen-group">
          <h2>Lịch sử thanh toán</h2>
          <div className="entry-list">
            {t.payments.map((p, i) => (
              <section className="debt-row" key={i}>
                <span>
                  {person(p.from)} → {person(p.to)}
                </span>
                <strong>{money(p.amount)}</strong>
              </section>
            ))}
          </div>
        </div>
      )}
      <div className="screen-group">
        <h2>Lịch sử chi tiêu</h2>
        {!!t.expenses.length && (
          <div className="expense-filters">
            <label>
              Tìm khoản chi
              <input
                type="search"
                value={query}
                placeholder="Tên, ngày, người trả..."
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <label>
              Danh mục chi phí
              <ExpenseCategorySelect
                value={category}
                onChange={setCategory}
                all={category === "all"}
              >
                <option value="all">Tất cả</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </ExpenseCategorySelect>
            </label>
            {(query || category !== "all") && (
              <button
                className="light"
                onClick={() => {
                  setQuery("");
                  setCategory("all");
                }}
              >
                Xóa lọc
              </button>
            )}
            <small role="status">
              {filtered.length}/{t.expenses.length} khoản chi
            </small>
          </div>
        )}
        {!filtered.length && (
          <div className="empty-state">
            <ReceiptText />
            <p>
              {t.expenses.length
                ? "Không tìm thấy khoản chi phù hợp."
                : "Chưa có khoản chi. Ghi khoản chi đầu tiên để bắt đầu."}
            </p>
            {!readOnly && !t.expenses.length && (
              <button
                type="button"
                className="light"
                disabled={busy}
                onClick={() => open("addExpense")}
              >
                <Plus aria-hidden="true" /> Thêm khoản đầu tiên
              </button>
            )}
          </div>
        )}
        <div className="entry-list">
          {filtered.map((e) => (
            <section className="expense-entry" key={e.id}>
              <div className="expense-entry-heading">
                <ExpenseCategoryIcon
                  category={e.category}
                  className="entry-icon"
                />
                <div>
                  <strong>{e.name}</strong>
                  <small>{e.category || "Khác"}</small>
                </div>
                <strong className="expense-amount">{money(e.amount)}</strong>
              </div>
              <div className="expense-entry-meta">
                <p>
                  <CalendarDays />
                  {date(e.date)} · {person(e.payer)} trả
                </p>
                <p>
                  {e.shares != null ? "Chia riêng: " : "Chia đều: "}
                  {expenseShares(e)
                    .map(
                      (amount, i) =>
                        person(e.people[i]) + " · " + money(amount),
                    )
                    .join(", ")}
                </p>
              </div>
              {!readOnly && (owner || user === e.author) && (
                <button
                  className="light compact-action"
                  disabled={busy}
                  onClick={() => open("editExpense", e.id)}
                >
                  <Pencil /> Sửa
                </button>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
