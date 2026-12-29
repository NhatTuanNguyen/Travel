import { FormEvent, ReactNode, useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { Run, Save } from "../hooks/useTravel";
import { Trip } from "../model";
import { titles, DialogState } from "./dialog";
import { TripFields } from "./TripFields";
import { ActivityFields } from "./ActivityFields";
import { ExpenseFields } from "./ExpenseFields";
import dynamic from "next/dynamic";
const InviteFields = dynamic(
  () => import("./InviteFields").then((m) => m.InviteFields),
  { ssr: false, loading: () => <p role="status">Đang mở chức năng mời…</p> },
);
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
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const shell = formRef.current?.closest(
      ".travel-dialog-overlay",
    )?.previousElementSibling;
    const background =
      shell instanceof HTMLElement && shell.classList.contains("shell")
        ? shell
        : null;
    const wasInert = background?.inert;
    if (background) background.inert = true;
    const frame = requestAnimationFrame(() => {
      const form = formRef.current;
      // Avoid opening the software keyboard immediately on phones. Desktop
      // users can type directly into the first field; invite sheets focus title.
      const input = window.matchMedia("(pointer: fine)").matches
        ? form?.querySelector<HTMLElement>(
            'input:not([type="hidden"]):not([disabled]),textarea',
          )
        : null;
      (input ?? form?.querySelector<HTMLElement>(".dialog-header h3"))?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      if (background) background.inert = wasInert ?? false;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  useEffect(() => {
    if (busy) formRef.current?.focus({ preventScroll: true });
  }, [busy]);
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
    if (busy) return;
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
      className="overlay travel-dialog-overlay"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) close();
        if (e.key === "Tab") {
          const items = [
            ...(formRef.current?.querySelectorAll<HTMLElement>(
              'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href]',
            ) ?? []),
          ].filter(
            (el) => !el.matches(":disabled") && el.getClientRects().length > 0,
          );
          const first = items[0],
            last = items[items.length - 1];
          const within = items.includes(document.activeElement as HTMLElement);
          if (!items.length) {
            e.preventDefault();
            formRef.current?.focus();
          } else if (
            e.shiftKey &&
            (!within || document.activeElement === first)
          ) {
            e.preventDefault();
            last?.focus();
          } else if (
            !e.shiftKey &&
            (!within || document.activeElement === last)
          ) {
            e.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <form
        className="travel-dialog"
        ref={formRef}
        role="dialog"
        aria-modal="true"
        aria-label={modal}
        aria-busy={busy}
        tabIndex={-1}
        onSubmit={submit}
      >
        <div className="dialog-header">
          <h3 tabIndex={-1}>{modal}</h3>
          <button
            type="button"
            className="light"
            aria-label="Đóng"
            disabled={busy}
            onClick={() => close()}
          >
            <X />
          </button>
        </div>

        {kind === "invite" ? (
          <fieldset className="dialog-fields" disabled={busy}>
            <InviteFields id={trip.id} user={user} run={run} close={close} />
          </fieldset>
        ) : (
          <>
            <fieldset className="dialog-fields" disabled={busy}>
              <label>
                Tên{" "}
                {isExpense
                  ? "khoản chi"
                  : isActivity
                    ? "hoạt động"
                    : "chuyến đi"}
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
            </fieldset>
            {warning}
            <div className="dialog-footer">
              <button disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</button>
              {item && (
                <button
                  disabled={busy}
                  type="button"
                  className="danger-button"
                  onClick={remove}
                >
                  Xóa
                </button>
              )}
            </div>
          </>
        )}
        {kind === "invite" && warning}
      </form>
    </div>
  );
}
