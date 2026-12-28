import { Spending } from "../components/Spending";
import { balances, Trip } from "../model";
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
  const person = (uid: string) => t?.members.find((m) => m.id === uid)?.name;
  return (
    <>
      <Spending trip={t} />{" "}
      {t.members.length > 1 && (
        <>
          <h2>Cần thanh toán</h2>
          {!debts.length && <p>Đã cân bằng chi phí.</p>}
          {debts.map((p) => (
            <section className="bar" key={p.from + p.to}>
              {person(p.from)} → {person(p.to)} · {money(p.amount)}
              {(owner || p.from === user) && <button
                className="light"
                onClick={() =>
                  confirm("Xác nhận đã chuyển " + money(p.amount) + "?") &&
                  run(() => save({ ...t, payments: [...t.payments, p] }))
                }
              >
                Đã chuyển
              </button>}
            </section>
          ))}
        </>
      )}
      <h2>Lịch sử chi tiêu</h2>
      {[...t.expenses]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((e) => (
          <section key={e.id}>
            <div className="bar">
              <strong>
                {e.name} · {money(e.amount)}
              </strong>
              {(owner || user === e.author) && (
                <button
                  className="light"
                  onClick={() => open("editExpense", e.id)}
                >
                  Sửa
                </button>
              )}
            </div>
            <p>
              {e.category || "Khác"} · {date(e.date)} · {person(e.payer)} trả ·{" "}
              {e.people.map(person).join(", ")}
            </p>
          </section>
        ))}
    </>
  );
}
