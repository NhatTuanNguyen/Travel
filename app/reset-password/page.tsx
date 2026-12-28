import { redirect } from "next/navigation";
import { ResetPassword } from "../screens/ResetPassword";
import { readSupabaseConfig } from "../lib/supabase/config";
import { safeReturnTo } from "../lib/supabase/auth-flow";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (readSupabaseConfig().mode !== "live") redirect("/trips");
  const params = await searchParams;
  return <ResetPassword next={safeReturnTo(params.next)} />;
}
