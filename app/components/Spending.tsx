import type { Trip } from "../model";
import { PieChart, Pie, Cell } from "recharts";
import { expenseCategories, spendingTotals } from "../lib/spending";
export const categories=expenseCategories;
const palette = ["#129589", "#ff845f", "#6578bf", "#efbc58", "#a4b6b3"];
export function Spending({ trip }: { trip: Trip }) {
  const {totals,total}=spendingTotals(trip.expenses);
  const data=categories.map((name,i)=>({name,color:palette[i],value:totals[name]})).filter(x=>x.value);
  const fmt = (n: number) => n.toLocaleString("vi-VN") + " ₫";
  return (
    <section className="summary">
      <div>
        Tổng đã chi<h2>{fmt(total)}</h2>
        {!!trip.budget && (
          <>
            <progress value={total} max={trip.budget} />
            <p>Ngân sách {fmt(trip.budget)}</p>
            <p className={total>trip.budget?"budget-over":"budget-left"}>
              {total>trip.budget?"Vượt ngân sách ":"Còn lại "}{fmt(Math.abs(trip.budget-total))}
            </p>
          </>
        )}
      </div>
      {total > 0 && (
        <>
          <PieChart width={144} height={144}>
            <Pie
              data={data}
              dataKey="value"
              innerRadius={47}
              outerRadius={66}
              paddingAngle={2}
            >
              {data.map((d) => (
                <Cell key={d.name} fill={d.color} />
              ))}
            </Pie>
          </PieChart>
          <div>
            {data.map((d) => (
              <p key={d.name}>
                <i style={{ background: d.color }} />
                {d.name} · {fmt(d.value)}
              </p>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
