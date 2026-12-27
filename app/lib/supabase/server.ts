import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "./database.types";
import { readSupabaseConfig, type LiveConfiguration } from "./config";

// Keep the legacy API's explicit Bearer contract during phase 3. PostgREST
// validates the user's JWT and invokes the RPC under that user's permissions.
export function createBearerClient(config: LiveConfiguration, accessToken: string) {
  return createClient<Database>(config.url, config.key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

// Request-scoped; only call from Route Handlers / Server Actions, where
// Next.js can write cookies. Protected Server Components and refresh proxy
// are intentionally deferred until phase 4. Do not authorize from getSession().
export async function createCookieClient() {
  const config = readSupabaseConfig();
  if (config.mode !== "live")
    throw new Error(config.mode === "invalid" ? config.message : "Supabase chưa được cấu hình.");
  const store = await cookies();
  return createServerClient<Database>(config.url, config.key, {
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(updates) {
        for (const { name, value, options } of updates) store.set(name, value, options);
      },
    },
  });
}
