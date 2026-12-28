import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "./styles.css";
import "./ui.css";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = {
  title: "ViVu · Chuyến đi của tôi",
  description:
    "Lên kế hoạch du lịch, chia chi phí, checklist hành lý và album cùng bạn bè.",
  applicationName: "ViVu",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/vivu.svg", type: "image/svg+xml" },
      { url: "/icons/vivu-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/vivu-180.png",
  },
  appleWebApp: { capable: true, title: "ViVu", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#087f74",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
