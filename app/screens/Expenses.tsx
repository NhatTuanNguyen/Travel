import { useState } from "react";
import { ReceiptText, CheckCircle2, Pencil, CalendarDays } from "lucide-react";
import { Spending, categories } from "../components/Spending";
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
}: {
  trip: Trip;
  user: string;
  open: Open;
  run: Run;
  save: Save;
}) {
  const owner = t.owner === user;
  const finances = memberFinances(t);
  const debts = balances(t, finances);
  const membersById = new Map(t.members.map((m) => [m.id, m]));
  const person = (uid: string) => membersById.get(uid)?.name ?? uid;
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
      <div className="screen-group">
        <h2>Chi tiêu từng thành viên</h2>
        <div className="expense-member-summary">
          {finances.map((f) => (
            <section className="expense-member-card" key={f.id}>
              <h3>
                {person(f.id)}
                {f.id === user ? " (Bạn)" : ""}
                {membersById.get(f.id)?.removed ? " (đã rời)" : ""}
              </h3>
              <dl>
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
                <div>
                  <dt
                    className={
                      f.net < BigInt(0)
                        ? "expense-net-debt"
                        : f.net > BigInt(0)
                          ? "expense-net-credit"
                          : ""
                    }
                  >
                    {f.net < BigInt(0)
                      ? "Còn phải trả"
                      : f.net > BigInt(0)
                        ? "Còn được nhận"
                        : "Đã cân bằng"}
                  </dt>
                  <dd>{money(f.net < BigInt(0) ? -f.net : f.net)}</dd>
                </div>
              </dl>
            </section>
          ))}
        </div>
      </div>
      {t.members.length > 1 && (
        <div className="screen-group">
          <h2>Cần thanh toán</h2>
          {!!debts.length && (
            <p>
              Gợi ý giảm số lần chuyển tiền. Chỉ xác nhận sau khi thực sự chuyển
              khoản.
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
                {(owner || p.from === user) && (
                  <button
                    className="light"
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
                    Đã chuyển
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
