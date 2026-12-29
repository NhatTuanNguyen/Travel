import type { Metadata } from "next";
import { AdminFeedback } from "./AdminFeedback";
export const metadata: Metadata = { title: "Quản lý góp ý · ViVu" };
export default function Page() {
  return <AdminFeedback />;
}
