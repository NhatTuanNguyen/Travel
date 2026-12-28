export const packingCategories = {
  essential: "Giấy tờ & thiết yếu",
  clothing: "Quần áo",
  toiletries: "Vệ sinh & chăm sóc",
  electronics: "Thiết bị điện tử",
  activity: "Theo chuyến đi",
  other: "Khác",
} as const;
export type PackingCategory = keyof typeof packingCategories;
export type PackingItem = {
  id: string;
  label: string;
  category: PackingCategory;
  done: boolean;
};
export type PackingDraft = Omit<PackingItem, "id" | "done">;
export type PackingAction =
  | { op: "add"; items: Omit<PackingItem, "done">[] }
  | { op: "toggle"; id: string; done: boolean }
  | { op: "remove"; id: string }
  | { op: "reset" };
export function packingSuggestions(place: string): PackingDraft[] {
  const suggestions: PackingDraft[] = [
    { label: "CCCD / hộ chiếu", category: "essential" },
    { label: "Vé và thông tin đặt phòng", category: "essential" },
    { label: "Ví tiền và thẻ", category: "essential" },
    { label: "Thuốc cá nhân", category: "essential" },
    { label: "Quần áo và đồ lót", category: "clothing" },
    { label: "Giày hoặc dép phù hợp", category: "clothing" },
    { label: "Bàn chải và đồ vệ sinh", category: "toiletries" },
    { label: "Kem chống nắng", category: "toiletries" },
    { label: "Sạc điện thoại", category: "electronics" },
    { label: "Pin dự phòng", category: "electronics" },
  ];
  const words = place
    .normalize("NFC")
    .toLocaleLowerCase("vi")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const p = words
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
  // Match whole names and explicit beach terms, not accent-folded
  // substrings such as Điện Biên or Biên Hòa.
  const beach =
    /(?:^| )biển(?: |$)/u.test(words) ||
    p === "bien" ||
    /(?:^| )(?:bai bien|di bien|du lich bien|ven bien|gan bien|vung tau|nha trang|ha long|phu quoc|mui ne|da nang)(?: |$)/.test(p);
  const mountain =
    /(?:^| )(?:da lat|nui|sapa|sa pa|ha giang|dien bien|moc chau|cao nguyen)(?: |$)/.test(p);
  if (beach)
    suggestions.push(
      { label: "Đồ bơi", category: "activity" },
      { label: "Túi chống nước", category: "activity" },
    );
  if (mountain)
    suggestions.push(
      { label: "Áo khoác", category: "activity" },
      { label: "Áo mưa / ô", category: "activity" },
    );
  if (!beach && !mountain)
    suggestions.push(
      { label: "Bình nước", category: "activity" },
      { label: "Túi nhỏ đi chơi", category: "activity" },
    );
  return suggestions;
}
export function parsePacking(value: unknown): PackingItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is PackingItem =>
    Boolean(
      item &&
      typeof item.id === "string" &&
      typeof item.label === "string" &&
      Object.hasOwn(packingCategories, item.category) &&
      typeof item.done === "boolean",
    ),
  );
}
export function applyPacking(
  items: PackingItem[],
  action: PackingAction,
): PackingItem[] {
  if (action.op === "toggle")
    return items.map((item) =>
      item.id === action.id ? { ...item, done: action.done } : item,
    );
  if (action.op === "remove")
    return items.filter((item) => item.id !== action.id);
  if (action.op === "reset")
    return items.map((item) => ({ ...item, done: false }));
  const next = [...items];
  for (const raw of action.items) {
    const label = raw.label.trim();
    if (
      !label ||
      label.length > 120 ||
      !Object.hasOwn(packingCategories, raw.category)
    )
      throw Error("Mục hành lý không hợp lệ.");
    if (
      next.some(
        (item) =>
          item.id === raw.id ||
          (item.category === raw.category &&
            item.label.toLocaleLowerCase("vi") ===
              label.toLocaleLowerCase("vi")),
      )
    )
      continue;
    if (next.length >= 200) throw Error("Checklist tối đa 200 mục.");
    next.push({ ...raw, label, done: false });
  }
  return next;
}
