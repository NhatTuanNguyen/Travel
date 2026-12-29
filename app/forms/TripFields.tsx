import { useState } from "react";
import { Trip } from "../model";
import { CoverChoice } from "../components/TripVisuals";
export function TripFields({ trip: t, today }: { trip?: Trip; today: string }) {
  const [guestNames, setGuestNames] = useState<string[]>([]);
  const [start, setStart] = useState(t?.start || today);
  const [end, setEnd] = useState(t?.end || today);
  const endLimit = new Date(Date.parse(start) + 365 * 86400000);
  const latestEnd =
    Number.isFinite(+endLimit) && endLimit.getUTCFullYear() <= 9999
      ? endLimit.toISOString().slice(0, 10)
      : undefined;
  return (
    <>
      {" "}
      <label>
        Điểm đến
        <input name="place" required maxLength={120} defaultValue={t?.place} />
      </label>
      <div className="trip-date-fields">
        <label>
          Ngày đi
          <input
            name="start"
            type="date"
            required
            value={start}
            onChange={(e) => {
              const value = e.target.value;
              setStart(value);
              // A future departure should not leave a past return date.
              if (value && (!end || end < value)) setEnd(value);
            }}
          />
        </label>
        <label>
          Ngày về
          <input
            name="end"
            type="date"
            required
            min={start || undefined}
            max={latestEnd}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <small>Tối đa 366 ngày. Có thể chỉnh lịch trình sau.</small>
      </div>
      <label>
        Ngân sách (₫)
        <input
          name="budget"
          type="number"
          inputMode="numeric"
          min="0"
          max={Number.MAX_SAFE_INTEGER}
          placeholder="Không bắt buộc"
          defaultValue={t?.budget || ""}
        />
      </label>
      <CoverChoice trip={t} />
      {!t && (
        <fieldset className="guest-members-fields">
          <legend>Thành viên chưa có tài khoản (không bắt buộc)</legend>
          <p>
            Thêm tên để chia chi phí ngay. Sau này họ có thể liên kết khi nhận
            lời mời.
          </p>
          {guestNames.map((name, index) => (
            <div key={index}>
              <label>
                Tên thành viên {index + 1}
                <input
                  name="guestName"
                  maxLength={60}
                  required
                  value={name}
                  onChange={(e) =>
                    setGuestNames((values) =>
                      values.map((v, i) => (i === index ? e.target.value : v)),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="light"
                onClick={() =>
                  setGuestNames((values) =>
                    values.filter((_, i) => i !== index),
                  )
                }
              >
                Bỏ tên {index + 1}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="light"
            disabled={guestNames.length >= 199}
            onClick={() => setGuestNames((values) => [...values, ""])}
          >
            + Thêm thành viên
          </button>
        </fieldset>
      )}
    </>
  );
}
