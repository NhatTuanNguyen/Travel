import { Bug, Lightbulb, MessageCircleHeart } from "lucide-react";
import { feedbackCategories, feedbackStatuses, type FeedbackCategory, type FeedbackItem } from "./model";
import styles from "./Feedback.module.css";

export const categoryIcons = {
  bug: Bug,
  feature: Lightbulb,
  experience: MessageCircleHeart,
} satisfies Record<FeedbackCategory, typeof Bug>;

export function FeedbackCard({ item, children }: { item: FeedbackItem; children?: React.ReactNode }) {
  const Icon = categoryIcons[item.category];
  const created = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(item.createdAt));
  return (
    <article className={styles.item}>
      <div className={styles.itemTop}>
        <span className={styles.category}><Icon size={16} aria-hidden="true" /> {feedbackCategories[item.category]}</span>
        <span className={styles.status} data-status={item.status}>{feedbackStatuses[item.status]}</span>
      </div>
      <h3>{item.title}</h3>
      <p className={styles.message}>{item.message}</p>
      <small className={styles.date}>Gửi lúc <time dateTime={item.createdAt}>{created}</time></small>
      {item.reporterId && <small className={styles.reporter}>ID người gửi: <code>{item.reporterId}</code></small>}
      {children}
    </article>
  );
}
