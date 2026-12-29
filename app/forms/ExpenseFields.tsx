import { useState } from "react";
import { Expense, Trip } from "../model";
import { active, money } from "../lib/trips";
import { expenseCategories, expenseCategoryOptions } from "../lib/spending";
import { expensePeopleOrder } from "../lib/editTrip";
import { equalShares, validCustomShares } from "../lib/expense-split.mjs";
import { ExpenseCategorySelect } from "../components/ExpenseCategoryIcon";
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
  const [category, setCategory] = useState(cost?.category ?? "Khác");
  const [selected, setSelected] = useState(
    cost?.people ?? active(t).map((m) => m.id),
  );
  const [mode, setMode] = useState<"equal" | "custom">(
    cost?.shares != null ? "custom" : "equal",
  );
  const [manual, setManual] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (cost?.shares ?? []).map((share, index) => [
        cost!.people[index],
        String(share),
      ]),
    ),
  );
  const members = t.members.filter(
    (m) => !m.removed || cost?.people.includes(m.id),
  );
  const memberById = new Map(members.map((member) => [member.id, member]));
  // Display the same order used by the integer remainder algorithm.
  const orderedPeople = expensePeopleOrder(
    cost?.people ?? [],
    members.map((m) => m.id),
  ).flatMap((id) => memberById.get(id) ?? []);
  const people = orderedPeople.filter((m) => selected.includes(m.id));
  const shareValues = people.map((m) =>
    !Object.hasOwn(manual, m.id) || manual[m.id] === ""
      ? NaN
      : Number(manual[m.id]),
  );
  const ready = Number.isSafeInteger(amount) && amount > 0;
  const valid =
    ready &&
    validCustomShares(
      shareValues,
      amount,
      people.map((m) => m.id),
    );
  const entered = shareValues.reduce(
    (sum, value) =>
      sum +
      (Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : BigInt(0)),
    BigInt(0),
  );
  const count = people.length;
  function fillEqualAmounts() {
    const shares = equalShares(ready ? amount : 0, count);
    setManual(
      Object.fromEntries(people.map((m, i) => [m.id, String(shares[i] ?? 0)])),
    );
  }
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
        <ExpenseCategorySelect
          name="category"
          value={category}
          onChange={setCategory}
        >
          {expenseCategoryOptions(cost?.category).map((c) => (
            <option key={c} value={c}>
              {c || "Không phân loại"}
              {expenseCategories.some((category) => category === c)
                ? ""
                : " (cũ)"}
            </option>
          ))}
        </ExpenseCategorySelect>
      </label>
      <label>
        Số tiền (₫)
        <input
          name="amount"
          type="number"
          inputMode="numeric"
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
      <fieldset className="expense-split-mode">
        <legend>Kiểu chia tiền</legend>
        <div className="expense-split-options">
          <label className="check">
            <input
              type="radio"
              name="splitMode"
              value="equal"
              checked={mode === "equal"}
              onChange={() => setMode("equal")}
            />
            Chia đều
          </label>
          <label className="check">
            <input
              type="radio"
              name="splitMode"
              value="custom"
              checked={mode === "custom"}
              onChange={() => {
                if (!Object.keys(manual).length) fillEqualAmounts();
                setMode("custom");
              }}
            />
            Nhập từng người
          </label>
        </div>
      </fieldset>
      <div className="expense-members-heading">
        <div>
          <b>{mode === "equal" ? "Chia đều cho" : "Chọn người chia"}</b>
          <small>
            {count}/{orderedPeople.length} đã chọn
          </small>
        </div>
        <button
          type="button"
          className="light"
          onClick={() => {
            if (count === orderedPeople.length) {
              setSelected([]);
            } else {
              setSelected(orderedPeople.map((m) => m.id));
              if (mode === "custom") {
                setManual((previous) => ({
                  ...Object.fromEntries(orderedPeople.map((m) => [m.id, "0"])),
                  ...previous,
                }));
              }
            }
          }}
        >
          {count === orderedPeople.length ? "Bỏ chọn tất cả" : "Chọn tất cả"}
        </button>
      </div>
      <div className="expense-split-members">
        {orderedPeople.map((m) => (
          <div className="expense-split-member" key={m.id}>
            <label className="check">
              <input
                type="checkbox"
                name="people"
                value={m.id}
                checked={selected.includes(m.id)}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setSelected((previous) =>
                    checked
                      ? [...previous, m.id]
                      : previous.filter((id) => id !== m.id),
                  );
                  if (
                    checked &&
                    mode === "custom" &&
                    !Object.hasOwn(manual, m.id)
                  )
                    setManual((previous) => ({ ...previous, [m.id]: "0" }));
                }}
              />
              {m.name}
              {m.removed ? " (đã rời)" : ""}
            </label>
            {mode === "custom" && selected.includes(m.id) && (
              <label className="expense-share-input">
                <span>Số tiền của {m.name} (₫)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  name={"share:" + m.id}
                  value={Object.hasOwn(manual, m.id) ? manual[m.id] : ""}
                  min="0"
                  max={Number.MAX_SAFE_INTEGER}
                  step="1"
                  required
                  onChange={(e) =>
                    setManual((previous) => ({
                      ...previous,
                      [m.id]: e.target.value,
                    }))
                  }
                />
              </label>
            )}
          </div>
        ))}
      </div>
      {mode === "equal" && count === 0 && (
        <p aria-live="polite">Chọn ít nhất một thành viên.</p>
      )}
      {mode === "equal" && count > 0 && ready && (
        <span>
          {money(Math.floor(amount / count))} mỗi người
          {amount % count > 0
            ? " · " + (amount % count) + " người đầu thêm 1 ₫"
            : ""}
        </span>
      )}
      {mode === "custom" && (
        <div className="expense-share-summary">
          <p aria-live="polite">
            Đã chia: {money(entered)} / {money(ready ? amount : 0)}.
          </p>
          <p aria-live="polite">
            {valid
              ? "Tổng tiền đã khớp."
              : !ready
                ? "Nhập tổng tiền khoản chi."
                : !count
                  ? "Chọn ít nhất một thành viên."
                  : shareValues.some(
                        (value) => !Number.isSafeInteger(value) || value < 0,
                      )
                    ? "Nhập số tiền nguyên không âm cho mỗi người đã chọn."
                    : entered > BigInt(amount)
                      ? "Vượt " + money(entered - BigInt(amount))
                      : "Còn " +
                        money(BigInt(amount) - entered) +
                        " chưa chia."}
          </p>
          <button type="button" className="light" onClick={fillEqualAmounts}>
            Điền theo chia đều
          </button>
          <small>
            Có thể nhập 0 ₫ cho một người được chọn. Tổng phải bằng số tiền
            khoản chi.
          </small>
        </div>
      )}
    </>
  );
}
