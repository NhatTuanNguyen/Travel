import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/trips",
    name: "ViVu — Chuyến đi của tôi",
    short_name: "ViVu",
    description: "Lên lịch trình, chia chi phí và lưu ảnh cùng bạn bè.",
    lang: "vi",
    start_url: "/trips",
    scope: "/",
    display: "standalone",
    background_color: "#f7f9fb",
    theme_color: "#07776d",
    icons: [
      {
        src: "/icons/vivu-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/vivu-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/vivu-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
