import { useState } from "react";
import { Expense, Trip } from "../model";
import { active, money } from "../lib/trips";
import { expenseCategories, expenseCategoryOptions } from "../lib/spending";
import { expensePeopleOrder } from "../lib/editTrip";
export function ExpenseFields({
  trip: t,
  expense: cost,
  today,
  user,
}: {
  trip: Trip;
  expense?: Expense;
  today: string;
  user: string;
}) {
  const [amount, setAmount] = useState(cost?.amount || 0);
  const [count, setCount] = useState(cost?.people.length ?? active(t).length);
  const members = t.members.filter(
    (m) => !m.removed || cost?.people.includes(m.id),
  );
  const memberById = new Map(members.map((member) => [member.id, member]));
  // Display the same order used by the integer remainder algorithm.
  const orderedPeople = expensePeopleOrder(
    cost?.people ?? [],
    members.map((m) => m.id),
  ).flatMap((id) => memberById.get(id) ?? []);
  return (
    <>
      <label>
        Ngày
        <input
          type="date"
          name="date"
          required
          defaultValue={cost?.date || today}
        />
      </label>
      <label>
        Danh mục
        <select name="category" defaultValue={cost?.category ?? "Khác"}>
          {expenseCategoryOptions(cost?.category).map((c) => (
            <option key={c} value={c}>
              {c || "Không phân loại"}
              {expenseCategories.some((category) => category === c)
                ? ""
                : " (cũ)"}
            </option>
          ))}
        </select>
      </label>
      <label>
        Số tiền (₫)
        <input
          name="amount"
          type="number"
          required
          min="1"
          max={Number.MAX_SAFE_INTEGER}
          defaultValue={cost?.amount}
          onChange={(e) => setAmount(Number(e.target.value))}
        />
      </label>
      <label>
        Người trả
        <select name="payer" defaultValue={cost?.payer || user}>
          {t.members
            .filter((m) => !m.removed || m.id === cost?.payer)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
        </select>
      </label>
      <b>Chia đều cho</b>
      {orderedPeople.map((m) => (
        <label className="check" key={m.id}>
          <input
            type="checkbox"
            name="people"
            value={m.id}
            defaultChecked={!cost || cost.people.includes(m.id)}
            onChange={(e) => {
              const delta = e.target.checked ? 1 : -1;
              setCount((previous) => previous + delta);
            }}
          />
          {m.name}
        </label>
      ))}
      {count > 0 && (
        <span>
          {money(Math.floor(amount / count))} mỗi người
          {amount % count > 0
            ? " · " + (amount % count) + " người đầu thêm 1 ₫"
            : ""}
        </span>
      )}
    </>
  );
}
