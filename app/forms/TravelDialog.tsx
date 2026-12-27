import { FormEvent, ReactNode } from "react";
import { X } from "lucide-react";
import type { Run, Save } from "../hooks/useTravel";
import { Trip } from "../model";
import { titles, DialogState } from "./dialog";
import { TripFields } from "./TripFields";
import { ActivityFields } from "./ActivityFields";
import { ExpenseFields } from "./ExpenseFields";
import { InviteFields } from "./InviteFields";
import { tripFromForm, withActivity, withExpense } from "../lib/editTrip";

type Props = {
  dialog: DialogState;
  trip?: Trip;
  user: string;
  who: string;
  today: string;
  current: string;
  pick: (date: string) => void;
  close: () => void;
  run: Run;
  save: Save;
  busy: boolean;
  warning: ReactNode;
};
export function TravelDialog({
  dialog,
  trip,
  user,
  who,
  today,
  current,
  pick,
  close,
  run,
  save,
  busy,
  warning,
}: Props) {
  const { kind, item } = dialog;
  const modal = titles[kind];
  const isActivity = kind === "editActivity" || kind === "addActivity";
  const isExpense = kind === "editExpense" || kind === "addExpense";
  const activity = isActivity
    ? trip?.events.find((e) => e.id === item)
    : undefined;
  const expense = isExpense
    ? trip?.expenses.find((e) => e.id === item)
    : undefined;
  const name = activity?.name ?? expense?.name ?? trip?.name;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      if (kind === "invite") return;
      if (kind === "create" || kind === "settings") {
        await save(tripFromForm(form, user, who, trip), kind === "create");
        pick("");
      } else if (trip && isActivity) {
        await save(withActivity(trip, form, item));
        pick(String(form.get("date")));
      } else if (trip && isExpense) {
        await save(withExpense(trip, form, user, expense));
      }
      close();
    });
  }
  function remove() {
    if (!trip || !item || !confirm("Xóa " + name + "?")) return;
    void run(async () => {
      const changes = isActivity
        ? { events: trip.events.filter((e) => e.id !== item) }
        : { expenses: trip.expenses.filter((e) => e.id !== item) };
      await save({ ...trip, ...changes });
      close();
    });
  }
  return (
    <div
      className="overlay"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <form role="dialog" aria-label={modal} onSubmit={submit}>
        <div className="bar">
          <h3>{modal}</h3>
          <button
            type="button"
            className="light"
            aria-label="Đóng"
            onClick={() => close()}
          >
            <X />
          </button>
        </div>

        {kind === "invite" ? (
          <InviteFields id={trip.id} run={run} close={close} />
        ) : (
          <>
            <label>
              Tên{" "}
              {isExpense ? "khoản chi" : isActivity ? "hoạt động" : "chuyến đi"}
              <input
                required
                name="name"
                maxLength={90}
                defaultValue={item || kind === "settings" ? name : ""}
              />
            </label>
            {isActivity ? (
              <ActivityFields
                trip={trip}
                current={current}
                activity={activity}
              />
            ) : isExpense ? (
              <ExpenseFields
                trip={trip}
                today={today}
                expense={expense}
                user={user}
              />
            ) : (
              <TripFields trip={trip} today={today} />
            )}
            <button disabled={busy}>Lưu</button>
            {item && (
              <button
                disabled={busy}
                type="button"
                className="light"
                onClick={remove}
              >
                Xóa
              </button>
            )}
          </>
        )}
        {warning}
      </form>
    </div>
  );
}
