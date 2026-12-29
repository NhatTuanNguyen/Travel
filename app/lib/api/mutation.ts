import type { Trip } from "../../model";
type Mutation = {
  method: "POST" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  version?: number;
};
const fields = (t: Trip) => ({
  name: t.name,
  place: t.place,
  start: t.start,
  end: t.end,
  budget: t.budget ?? 0,
  cover: t.cover ?? "",
});
// JSONB does not preserve object-key insertion order. A same-version
// background refresh can reorder fields while a dialog holds a prior REST
// snapshot. Compare JSON values semantically, but preserve array order
// (e.g. expense share rounding and append-only settlements).
function canonicalJson(value: unknown) {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );
}
const eq = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b);
export function tripMutation(
  old: Trip | undefined,
  next: Trip,
  create = false,
): Mutation | null {
  const base = "/api/trips/" + encodeURIComponent(next.id);
  if (create)
    return {
      method: "POST",
      path: "/api/trips",
      body: {
        id: next.id, ...fields(next),
        ...(next.members.some(m=>m.id.startsWith("guest_"))?{
          guestNames:next.members.filter(m=>m.id.startsWith("guest_")).map(m=>m.name),
        }:{}),
      },
    };
  if (!old || old.id !== next.id || old.version !== next.version)
    throw Error("Dữ liệu đã thay đổi. Hãy tải lại trang.");
  if (!eq(old.members, next.members) || old.owner !== next.owner)
    throw Error("Cập nhật thành viên bằng chức năng Thành viên.");
  const operations: Mutation[] = [];
  const push = (op: Mutation) =>
    operations.push({ ...op, version: old.version });
  if (!eq(fields(old), fields(next)))
    push({ method: "PATCH", path: base, body: fields(next) });
  for (const [collection, previous, current] of [
    ["activities", old.events, next.events],
    ["expenses", old.expenses, next.expenses],
  ] as const) {
    // Index each collection once: editing a single item in a long trip
    // should not repeatedly scan every historical activity and expense.
    const previousById = new Map(previous.map((item) => [item.id, item] as const));
    const currentIds = new Set(current.map((item) => item.id));
    for (const value of current) {
      const prior = previousById.get(value.id);
      if (!prior)
        push({ method: "POST", path: base + "/" + collection, body: value });
      else if (!eq(prior, value))
        push({
          method: "PATCH",
          path:
            "/api/" +
            collection +
            "/" +
            encodeURIComponent(value.id) +
            "?tripId=" +
            encodeURIComponent(next.id),
          body: value,
        });
    }
    for (const prior of previous)
      if (!currentIds.has(prior.id))
        push({
          method: "DELETE",
          path:
            "/api/" +
            collection +
            "/" +
            encodeURIComponent(prior.id) +
            "?tripId=" +
            encodeURIComponent(next.id),
        });
  }
  if (!eq(old.payments, next.payments)) {
    if (
      next.payments.length !== old.payments.length + 1 ||
      !eq(old.payments, next.payments.slice(0, -1))
    )
      throw Error("Chỉ có thể ghi nhận một khoản thanh toán mới.");
    push({
      method: "POST",
      path: base + "/settlements",
      body: next.payments.at(-1),
    });
  }
  if (operations.length > 1) throw Error("Vui lòng chỉnh sửa từng mục một.");
  return operations[0] ?? null;
}
