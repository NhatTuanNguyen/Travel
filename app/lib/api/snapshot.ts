import type { Trip } from "../../model";

export const FULL_LIST_INTERVAL_MS = 120_000;
export function needFullList({
  root,
  id,
  user,
  loadedUser,
  loaded,
  requested,
  completed,
  lastFullAt,
  now,
}: {
  root: string;
  id?: string;
  user: string;
  loadedUser: string;
  loaded: boolean;
  requested: number;
  completed: number;
  lastFullAt: number;
  now: number;
}) {
  return (
    root !== "trips" ||
    !id ||
    !loaded ||
    user !== loadedUser ||
    requested > completed ||
    now - lastFullAt >= FULL_LIST_INTERVAL_MS
  );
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
