import { redirect } from "next/navigation";
import { Login } from "../screens/Login";
import { readSupabaseConfig } from "../lib/supabase/config";
import { safeReturnTo } from "../lib/supabase/auth-flow";

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  if (readSupabaseConfig().mode === "demo") redirect("/trips");
  return <Login next={safeReturnTo(params.next)} callbackFailed={params.error === "oauth"} />;
}
