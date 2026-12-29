import type { Trip } from "../../model";

export const FULL_LIST_INTERVAL_MS = 120_000;
type TravelReadState = {
  root: string;
  id?: string;
  user: string;
  loadedUser: string;
  loaded: boolean;
  requested: number;
  completed: number;
  lastFullAt: number;
  now: number;
};
function requiresFullRefresh({
  user,
  loadedUser,
  loaded,
  requested,
  completed,
  lastFullAt,
  now,
}: TravelReadState) {
  return (
    !loaded ||
    !lastFullAt ||
    user !== loadedUser ||
    requested > completed ||
    now - lastFullAt >= FULL_LIST_INTERVAL_MS
  );
}
export function needFullList(state: TravelReadState) {
  return state.root !== "trips" || !state.id || requiresFullRefresh(state);
}
// Demo tabs show a separate read-only snapshot, never the private trip list.
export function travelReadMode(state: TravelReadState, currentTrip: boolean) {
  if (["profile", "settings", "admin", "feedback"].includes(state.root)) return "none";
  if (state.root === "demo-trip" && !requiresFullRefresh(state)) return "none";
  return currentTrip && !needFullList(state) ? "snapshot" : "list";
}
// Keep a confirmed list/identity on soft navigation. No skipped verification
// for direct entry, a new account, an expired snapshot, or any mutation.
export function reuseWorkspaceRoute({ root, id, now, verifiedAt, lastFullAt }: {
  root: string; id?: string; now: number; verifiedAt: number; lastFullAt: number;
}) {
  if (!verifiedAt || now - verifiedAt >= FULL_LIST_INTERVAL_MS) return false;
  if (root === "trips" && !id)
    return Boolean(lastFullAt && now - lastFullAt < FULL_LIST_INTERVAL_MS);
  return ["demo-trip", "profile", "settings", "admin", "feedback"].includes(root);
}
export function mergeTripSnapshot(
  trips: Trip[],
  id: string,
  snapshot: Trip | null,
): Trip[] {
  const old = trips.find((t) => t.id === id);
  if (!snapshot) return old ? trips.filter((t) => t.id !== id) : trips;
  if (snapshot.id !== id) throw Error("Phản hồi chuyến đi không hợp lệ.");
  if (!old) return [...trips, snapshot];
  if (snapshot === old || snapshot.version < old.version) return trips;
  return trips.map((t) => (t.id === id ? snapshot : t));
}
export function versionEtag(version: number) {
  return '"' + version + '"';
}
export function matchesTripEtag(
  header: string | null,
  version: number | undefined,
) {
  return version !== undefined && header === versionEtag(version);
}
