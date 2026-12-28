import { useState } from "react";
import { Trip } from "../model";
import { CoverChoice } from "../components/TripVisuals";
export function TripFields({ trip: t, today }: { trip?: Trip; today: string }) {
  const [guestNames, setGuestNames] = useState<string[]>([]);
  return (
    <>
      {" "}
      <label>
        Điểm đến
        <input name="place" required maxLength={120} defaultValue={t?.place} />
      </label>
      <CoverChoice trip={t} />
      <label>
        Ngân sách (₫)
        <input
          name="budget"
          type="number"
          min="0"
          max={Number.MAX_SAFE_INTEGER}
          defaultValue={t?.budget || ""}
        />
      </label>
      <label>
        Ngày đi
        <input
          name="start"
          type="date"
          required
          defaultValue={t?.start || today}
        />
      </label>
      <label>
        Ngày về
        <input name="end" type="date" required defaultValue={t?.end || today} />
      </label>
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
