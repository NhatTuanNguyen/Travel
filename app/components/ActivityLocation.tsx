import type { Activity } from "../model";
import { activityLocation } from "../lib/activity-location.mjs";

export function ActivityLocation({ activity }: { activity: Activity }) {
  const { name, place } = activityLocation(activity);
  return (
    <>
      {name && (
        <p className="activity-location">
          <strong>{name}</strong>
        </p>
      )}
      {place && <p className="activity-location">{place}</p>}
    </>
  );
}
