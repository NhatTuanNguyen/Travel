import { Trip } from "../model";
import { CoverChoice } from "../components/TripVisuals";
export function TripFields({ trip: t, today }: { trip?: Trip; today: string }) {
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
    </>
  );
}
