// Shared deterministic destination hints. They are suggestions, not verified
// geographic facts or AI classifications. Keep accented biển distinct from Biên.
/** @param {string} place */
export function destinationTraits(place) {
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
    /(?:^| )(?:bai bien|di bien|du lich bien|ven bien|gan bien|vung tau|nha trang|ha long|phu quoc|mui ne|da nang)(?: |$)/.test(
      p,
    );
  const mountain =
    /(?:^| )(?:da lat|nui|sapa|sa pa|ha giang|dien bien|moc chau|cao nguyen)(?: |$)/.test(
      p,
    );
  const cafe = /(?:^| )(?:cafe|coffee|ca phe|da lat)(?: |$)/.test(p);
  return { beach, mountain, cafe };
}
