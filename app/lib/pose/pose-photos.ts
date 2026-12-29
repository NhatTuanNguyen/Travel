// These are actual, locally hosted photographs, not AI-generated artwork.
// The source and license are exposed next to the gallery and in repository docs.
const ccBy = { label: "CC BY 2.0", url: "https://creativecommons.org/licenses/by/2.0/" };
const cc0 = { label: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/" };

function photo(id: string, name: string, alt: string, title: string, author: string,
  license: typeof ccBy, cropped = false) {
  return {
    id, name, alt, title, author, license, cropped,
    src: "/poses/photos/" + id + ".webp",
    thumb: "/poses/photos/" + id + "-thumb.webp",
    source: "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(title.replaceAll(" ", "_")),
  };
}

export const posePhotos = [
  photo("cafe-breakfast", "Bữa sáng ở cafe", "Ngồi bên bàn, nhìn xuống và mỉm cười khi cầm bánh",
    "Enjoying breakfast at a cafe with a croissant and coffee while smiling.jpg", "Nenad Stojković (Shixart1985)", ccBy),
  photo("cafe-window", "Nhìn qua cửa sổ", "Ngồi bên cửa sổ, tay cầm tách cà phê, nhìn nghiêng",
    "Man in suit drinks coffee while sitting by window in a modern cafe.jpg", "Nenad Stojković (Shixart1985)", ccBy),
  photo("sea-gaze", "Ngắm biển", "Đứng quay lưng, nhìn ra phía biển",
    "Woman looking off into the sea (Unsplash).jpg", "Suhyeon Choi", cc0),
  photo("beach-camera", "Dạo bờ biển", "Đứng ở bờ biển, hai tay đưa máy ảnh lên ngang mặt",
    "Jordan Bauer 2017-06-01 (Unsplash).jpg", "Jordan Bauer", cc0),
  photo("street-style", "Đứng thư thái", "Đứng hơi nghiêng người, hai tay trong túi áo",
    "Street portrait (Unsplash).jpg", "Clem Onojeghuo", cc0),
  photo("street-seat", "Ngồi tựa tường", "Ngồi sát tường, một chân duỗi về trước, chống nhẹ tay lên mặt",
    "Woman sitting on curb (Unsplash).jpg", "Aricka Lewis", cc0, true),
  photo("field-smile", "Cười giữa thiên nhiên", "Đứng giữa cánh đồng, nghiêng đầu, hai tay đặt phía trước",
    "Woman in a field (Unsplash).jpg", "Brooke Cagle", cc0),
  photo("street-steps", "Ngồi bậc thang", "Ngồi trên bậc thang, hai chân tách nhẹ, hai tay đặt trên đùi",
    "Man smiling on steps (Unsplash).jpg", "Brooke Cagle", cc0, true),
] as const;

// Keep the existing destination recommendation helpful without exposing
// category buttons. The selected result is always one actual photograph.
export function initialPosePhoto(legacyRecommendation: string) {
  const id = legacyRecommendation === "/poses/cafe.svg" ? "cafe-breakfast"
    : legacyRecommendation === "/poses/beach.svg" ? "sea-gaze" : "street-style";
  return posePhotos.find((p) => p.id === id)!.src;
}
