import type { Metadata } from "next";
import { readSupabaseConfig } from "../lib/supabase/config";
import { UserFeedback } from "./UserFeedback";
export const metadata: Metadata = { title: "Góp ý · ViVu" };
export default function FeedbackPage() {
  return <UserFeedback configured={readSupabaseConfig().mode === "live"} />;
}
