import { DEMO_TRIP_PATH } from "../lib/demo-trip/preview";
import { useState } from "react";
import { TravelLink as Link } from "../components/TravelLink";
import {
  Copy,
  Download,
  Printer,
  Share2,
  MapPin,
  CalendarDays,
} from "lucide-react";
import { balances, type Trip } from "../model";
import { expenseShares } from "../lib/expense-split.mjs";
import { money } from "../lib/trips";
import { spendingTotals } from "../lib/spending";
import {
  displayDate,
  expensesCsv,
  exportFilename,
  itineraryGroups,
  itineraryText,
} from "../lib/trip-export";
import { downloadFile } from "../lib/browser-file";
import { ActivityLocation } from "../components/ActivityLocation";

export function TripSummary({
  trip,
  readOnly = false,
}: {
  trip: Trip;
  readOnly?: boolean;
}) {
  const [costs, setCosts] = useState(false),
    [notice, setNotice] = useState(""),
    [showText, setShowText] = useState(false);
  const text = itineraryText(trip);
  const groups = itineraryGroups(trip),
    { total } = spendingTotals(trip.expenses);
  const debts = costs ? balances(trip) : [];
  const name = (id: string) =>
    trip.members.find((m) => m.id === id)?.name ?? id;
  async function copy() {
    setNotice("");
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Đã sao chép lịch trình.");
    } catch {
      setShowText(true);
      setNotice("Hãy chọn và sao chép nội dung bên dưới.");
    }
  }
  const saveText = () =>
    downloadFile(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
      exportFilename(trip.name, "lich-trinh", "txt"),
    );
  const saveCsv = () =>
    downloadFile(
      new Blob([expensesCsv(trip)], { type: "text/csv;charset=utf-8" }),
      exportFilename(trip.name, "chi-phi", "csv"),
    );
  return (
    <section className="trip-export-panel">
      <div className="export-actions no-print">
        <h2>Tổng hợp & xuất chuyến đi</h2>
        <p>
          Lưu lịch trình để xem offline, hoặc in và chọn Lưu PDF. Bản chia sẻ
          lịch không kèm dữ liệu chi phí.
        </p>
        <div className="export-buttons">
          <button onClick={() => window.print()}>
            <Printer />
            In / Lưu PDF
          </button>
          <button className="light" onClick={saveText}>
            <Download />
            Tải lịch TXT
          </button>
          <button className="light" onClick={() => void copy()}>
            <Copy />
            Sao chép lịch
          </button>
          {typeof navigator !== "undefined" &&
            typeof navigator.share === "function" && (
              <button
                className="light"
                onClick={() =>
                  void navigator
                    .share({ title: trip.name, text })
                    .catch((e) => {
                      if (e?.name !== "AbortError")
                        setNotice("Không thể chia sẻ. Hãy sao chép lịch.");
                    })
                }
              >
                <Share2 />
                Chia sẻ lịch
              </button>
            )}
          <button className="light" onClick={saveCsv}>
            <Download />
            CSV chi phí
          </button>
        </div>
        <label className="check export-cost-toggle">
          <input
            type="checkbox"
            checked={costs}
            onChange={(e) => setCosts(e.target.checked)}
          />{" "}
          Kèm chi phí và công nợ trong bản in/PDF
        </label>
        {notice && <p role="status">{notice}</p>}
        {showText && (
          <textarea
            aria-label="Lịch trình để sao chép"
            readOnly
            value={text}
            rows={8}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
        <Link
          href={
            (readOnly ? DEMO_TRIP_PATH : "/trips/" + trip.id) + "/itinerary"
          }
        >
          Quay lại lịch trình
        </Link>
      </div>
      <div className="export-document">
        <header>
          <small>
            ViVu · {readOnly ? "Lịch trình minh họa" : "Lịch trình chuyến đi"}
          </small>
          <h1>{trip.name}</h1>
          <p>
            <MapPin />
            {trip.place}
          </p>
          <p>
            <CalendarDays />
            {displayDate(trip.start)} – {displayDate(trip.end)}
          </p>
        </header>
        {groups.length ? (
          groups.map(({ date, events }) => (
            <section className="export-day" key={date}>
              <h2>{displayDate(date)}</h2>
              {events.map((event) => (
                <div className="export-event" key={event.id}>
                  <strong>{event.time || "Chưa chốt giờ"}</strong>
                  <div>
                    <b>{event.name}</b>
                    <ActivityLocation activity={event} />
                    {event.note && <p>{event.note}</p>}
                  </div>
                </div>
              ))}
            </section>
          ))
        ) : (
          <p>Chưa có hoạt động.</p>
        )}
        {costs && (
          <section className="export-finance">
            <h2>Chi phí & công nợ</h2>
            <p>
              Tổng đã chi: <strong>{money(total)}</strong>
            </p>
            {trip.budget ? (
              <p>
                Ngân sách: {money(trip.budget)} ·{" "}
                {total > trip.budget ? "Vượt " : "Còn "}
                {money(Math.abs(trip.budget - total))}
              </p>
            ) : null}
            {trip.expenses.map((expense) => (
              <div className="export-event" key={expense.id}>
                <strong>{money(expense.amount)}</strong>
                <div>
                  <b>{expense.name}</b>
                  <p>
                    {displayDate(expense.date)} · {name(expense.payer)} trả
                  </p>
                  <p>
                    {expense.shares != null ? "Chia riêng: " : "Chia đều: "}
                    {expenseShares(expense)
                      .map(
                        (amount, i) =>
                          name(expense.people[i]) + " · " + money(amount),
                      )
                      .join(", ")}
                  </p>
                </div>
              </div>
            ))}
            <h3>Công nợ còn lại</h3>
            {debts.length ? (
              debts.map((debt, index) => (
                <p key={debt.from + ":" + debt.to + ":" + index}>
                  {name(debt.from)} → {name(debt.to)}: {money(debt.amount)}
                </p>
              ))
            ) : (
              <p>Đã cân bằng chi phí.</p>
            )}
          </section>
        )}
      </div>
    </section>
  );
}
