import { Activity, Trip } from "../model";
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
        Địa điểm hoặc link bản đồ
        <input name="place" defaultValue={act?.place} />
      </label>
      <label>
        Ghi chú
        <textarea name="note" defaultValue={act?.note} />
      </label>
    </>
  );
}
