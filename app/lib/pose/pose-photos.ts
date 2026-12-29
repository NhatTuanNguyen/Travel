// Real photographs selected for Korean-inspired travel composition.
// All built-in presets and thumbnails use the iPhone portrait 3:4 frame.
// Each photo has an individual source and a verified reuse license.
const cc0 = { label: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/" };
const pexels = { label: "Pexels License", url: "https://www.pexels.com/license/" };

function photo(id: string, name: string, alt: string, title: string, author: string,
  license: typeof cc0, source?: string, subjects: 1 | 2 = 1) {
  return {
    id, name, alt, title, author, license, subjects, cropped: true,
    src: "/poses/photos/" + id + ".webp",
    thumb: "/poses/photos/" + id + "-thumb.webp",
    source: source ?? "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(title.replaceAll(" ", "_")),
  };
}

export const posePhotos = [
  photo("quiet-cafe", "Cafe nhẹ nhàng", "Ngồi nghiêng, chân bắt chéo, cầm tách cà phê và nhìn ra cửa sổ",
    "Slender Asian female having cup of coffee in quiet cafe", "Ketut Subiyanto", pexels,
    "https://www.pexels.com/photo/slender-asian-female-having-cup-of-coffee-in-quiet-cafe-4350287/"),
  photo("window-seoul", "Bên cửa sổ Seoul", "Ngồi trên bệ cửa sổ, co nhẹ chân và nhìn ra thành phố",
    "Looking Out A Window (Unsplash).jpg", "Alexandre Chambon", cc0),
  photo("sea-gaze", "Ngắm biển", "Đứng quay lưng, nhìn ra phía biển",
    "Woman looking off into the sea (Unsplash).jpg", "Suhyeon Choi", cc0),
  photo("seoul-street", "Dạo phố Seoul", "Đứng cạnh trụ thấp, một tay đặt lên trụ, nhìn nghiêng",
    "Stylish Woman Posing on a Vibrant Street in Seoul", "거열 박", pexels,
    "https://www.pexels.com/photo/stylish-woman-posing-on-a-vibrant-street-in-seoul-34586558/"),
  photo("seoul-stream", "Dạo bên suối Seoul", "Đứng trên phiến đá, một tay trong túi áo, hướng mắt sang bên",
    "Man Posing on Stone Steps by Seoul Waterway", "Theodore Nguyen", pexels,
    "https://www.pexels.com/photo/man-posing-on-stone-steps-by-seoul-waterway-31925302/"),
  photo("seoul-rooftop", "Ngồi trên sân thượng", "Ngồi xổm, một tay chạm cằm và nhìn sang bên",
    "Man in Black Jacket Posing at the Roof Top", "Joon Tae Kim", pexels,
    "https://www.pexels.com/photo/man-in-black-jacket-posing-at-the-roof-top-8460449/"),
  photo("couple-seoul", "Cặp đôi dạo phố", "Hai người nắm tay, bước đi và nhìn nhau trên phố Seoul",
    "Young Couple Strolling in Seoul's Vibrant Streets", "Nuhyil Ahammed", pexels,
    "https://www.pexels.com/photo/young-couple-strolling-in-seoul-s-vibrant-streets-40563478/", 2),
  photo("couple-beach", "Cặp đôi bên biển", "Hai người bước chân trần bên bờ biển, nhìn nhau và cười",
    "Romantic Couple on the Beach", "Đặng Thanh Tú", pexels,
    "https://www.pexels.com/photo/romantic-couple-on-the-beach-14992503/", 2),
] as const;

// Preserve destination hints without returning obsolete SVGs or remote images.
export function initialPosePhoto(legacyRecommendation: string) {
  const id = legacyRecommendation === "/poses/cafe.svg" ? "quiet-cafe"
    : legacyRecommendation === "/poses/beach.svg" ? "sea-gaze" : "seoul-street";
  return posePhotos.find((p) => p.id === id)!.src;
}
