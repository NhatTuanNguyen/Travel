export function foldVietnamese(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLocaleLowerCase("vi")
    .trim();
}
export function matchesSearch(query: string, ...fields: string[]) {
  const normalized = foldVietnamese(query).split(/\s+/).filter(Boolean);
  const text = foldVietnamese(fields.join(" "));
  return normalized.every((term) => text.includes(term));
}
