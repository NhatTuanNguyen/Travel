import { useState } from "react";
import { ReceiptText, CheckCircle2, Pencil, CalendarDays } from "lucide-react";
import { Spending, categories } from "../components/Spending";
import { matchesSearch } from "../lib/search";
import { balances, type Trip } from "../model";
import { date, money } from "../lib/trips";
import type { Run, Save } from "../hooks/useTravel";
import type { Open } from "../forms/dialog";

export function Expenses({
  trip: t,
  user,
  open,
  run,
  save,
}: {
  trip: Trip;
  user: string;
  open: Open;
  run: Run;
  save: Save;
}) {
  const owner = t.owner === user;
  const debts = balances(t);
  const person = (uid: string) =>
    t.members.find((m) => m.id === uid)?.name ?? uid;
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState("all");
  const filtered = t.expenses
    .filter((e) => {
      const group = categories.find((c) => c === e.category) ?? "Khác";
      return (
        (category === "all" || group === category) &&
        matchesSearch(
          query,
          e.name,
          e.category ?? "Khác",
          e.date,
          date(e.date),
          person(e.payer),
          ...e.people.map(person),
        )
      );
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="expenses-page">
      <Spending trip={t} />
      {t.members.length > 1 && (
        <div className="screen-group">
          <h2>Cần thanh toán</h2>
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
                {(owner || p.from === user) && (
                  <button
                    className="light"
                    onClick={() =>
                      confirm("Xác nhận đã chuyển " + money(p.amount) + "?") &&
                      run(() => save({ ...t, payments: [...t.payments, p] }))
                    }
                  >
                    Đã chuyển
                  </button>
                )}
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
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="all">Tất cả</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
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
          </div>
        )}
        <div className="entry-list">
          {filtered.map((e) => (
            <section className="expense-entry" key={e.id}>
              <div className="expense-entry-heading">
                <span className="entry-icon">
                  <ReceiptText />
                </span>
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
                <p>Chia cho {e.people.map(person).join(", ")}</p>
              </div>
              {(owner || user === e.author) && (
                <button
                  className="light compact-action"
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
