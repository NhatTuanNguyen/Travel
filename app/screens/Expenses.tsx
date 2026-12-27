import { useState } from "react";
import { Spending,categories } from "../components/Spending";
import { matchesSearch } from "../lib/search";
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
  const person = (uid: string) => t.members.find(m=>m.id===uid)?.name??uid;
  const [query,setQuery]=useState(""),[category,setCategory]=useState("all");
  const filtered=t.expenses.filter(e=>{
    const group=categories.find(c=>c===e.category)??"Khác";
    return (category==="all"||group===category)&&matchesSearch(query,e.name,e.category??"Khác",e.date,date(e.date),person(e.payer),...e.people.map(person));
  }).sort((a,b)=>b.date.localeCompare(a.date));
  return (
    <>
      <Spending trip={t} />{" "}
      {t.members.length > 1 && (
        <>
          <h2>Cần thanh toán</h2>
          {!debts.length && <p>Đã cân bằng chi phí.</p>}
          {debts.map((p,index) => (
            <section className="bar" key={p.from+":"+p.to+":"+index}>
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
      {!!t.expenses.length&&<div className="expense-filters">
        <label>Tìm khoản chi<input type="search" value={query} placeholder="Tên, ngày, người trả..." onChange={e=>setQuery(e.target.value)}/></label>
        <label>Danh mục chi phí<select value={category} onChange={e=>setCategory(e.target.value)}><option value="all">Tất cả</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        {(query||category!=="all")&&<button className="light" onClick={()=>{setQuery("");setCategory("all");}}>Xóa lọc</button>}
        <small role="status">{filtered.length}/{t.expenses.length} khoản chi</small>
      </div>}
      {!filtered.length&&<p>{t.expenses.length?"Không tìm thấy khoản chi phù hợp.":"Chưa có khoản chi. Ghi khoản chi đầu tiên để bắt đầu."}</p>}
      {filtered.map((e) => (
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
