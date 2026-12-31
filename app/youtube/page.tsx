import type { Metadata } from "next";
import { CirclePlay } from "lucide-react";
import YouTubeViewer from "./YouTubeViewer";
import styles from "./YouTube.module.css";

export const metadata: Metadata = {
  title: "Xem YouTube · ViVu",
  description: "Trình xem video YouTube nhúng.",
  robots: { index: false, follow: false },
};

// Deliberately outside the authenticated travel route group. No account,
// admin, Supabase request or shared workspace is needed for a public embed.
export default function Page() {
  return (
    <main className={styles.publicPage}>
      <header className={styles.publicHeader}>
        <span className={styles.linkIcon}><CirclePlay aria-hidden="true" /></span>
        <div>
          <h1>Xem YouTube</h1>
          <p>Trình phát video đơn giản, không cần đăng nhập.</p>
        </div>
      </header>
      <YouTubeViewer />
    </main>
  );
}
