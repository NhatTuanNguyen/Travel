import type { Trip } from "../model";
import styles from "../screens/Expenses.module.css";
import { Wallet, Target } from "lucide-react";
import { expenseCategories, spendingTotals } from "../lib/spending";
import { money } from "../lib/trips";
export const categories = expenseCategories;
const palette = ["#129589", "#ff845f", "#6578bf", "#efbc58", "#a4b6b3"];
export function Spending({ trip }: { trip: Trip }) {
  const { totals, total } = spendingTotals(trip.expenses);
  const data = categories
    .map((name, i) => ({ name, color: palette[i], value: totals[name] }))
    .filter((x) => x.value);
  let offset = 0;
  const segments: string[] = [];
  for (const [index, d] of data.entries()) {
    const start = offset;
    offset = index === data.length - 1 ? 100 : offset + (d.value / total) * 100;
    segments.push(d.color + " " + start + "% " + offset + "%");
  }
  return (
    <section className="spending-overview">
      <div className="spending-total">
        <span className="metric-label">
          <Wallet /> Tổng đã chi
        </span>
        <h2>{money(total)}</h2>
        <small>{trip.expenses.length} khoản chi</small>
      </div>
      <div className="spending-budget">
        <span className="metric-label">
          <Target /> Ngân sách
        </span>
        {trip.budget ? (
          <>
            <h3>{money(trip.budget)}</h3>
            <progress
              aria-label="Tiến độ sử dụng ngân sách"
              value={Math.min(total, trip.budget)}
              max={trip.budget}
            />
            <p
              className={
                "budget-remainder " +
                (total > trip.budget ? "budget-over" : "budget-left")
              }
            >
              <span>{total > trip.budget ? "Vượt ngân sách" : "Còn lại"}</span>
              <strong>{money(Math.abs(trip.budget - total))}</strong>
            </p>
          </>
        ) : (
          <p>Chưa đặt ngân sách.</p>
        )}
      </div>
      {total > 0 && (
        <div className="spending-breakdown">
          <h3>Chi theo danh mục</h3>
          <div className="spending-chart">
            <div
              className={styles.donut}
              aria-hidden="true"
              style={{ background: `conic-gradient(${segments.join(", ")})` }}
            >
              <span>{data.length} mục</span>
            </div>
            <div className="spending-legend">
              {data.map((d) => (
                <div key={d.name}>
                  <i style={{ background: d.color }} />
                  <span>{d.name}</span>
                  <b>{money(d.value)}</b>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
