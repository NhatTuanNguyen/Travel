import { Activity, Trip } from "../model";
import { ACTIVITY_PLACE_NAME_MAX } from "../lib/activity-location.mjs";
export function ActivityFields({
  trip,
  activity: act,
  current,
}: {
  trip: Trip;
  activity?: Activity;
  current: string;
}) {
  return (
    <>
      <label>
        Ngày
        <input
          type="date"
          name="date"
          required
          min={trip.start}
          max={trip.end}
          defaultValue={act?.date || current}
        />
      </label>
      <label>
        Giờ
        <input type="time" name="time" defaultValue={act?.time} />
      </label>
      <label>
        Tên địa điểm
        <input
          name="placeName"
          maxLength={ACTIVITY_PLACE_NAME_MAX}
          placeholder="Ví dụ: Cà phê Túi Mơ To"
          defaultValue={typeof act?.placeName === "string" ? act.placeName : ""}
        />
      </label>
      <label>
        Địa chỉ hoặc link bản đồ
        <input
          name="place"
          maxLength={200}
          placeholder="Ví dụ: 31 Sào Nam hoặc link Google Maps"
          defaultValue={act?.place}
        />
      </label>
      <label>
        Ghi chú
        <textarea name="note" maxLength={2000} defaultValue={act?.note} />
      </label>
    </>
  );
}
