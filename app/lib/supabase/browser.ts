import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";
import { readSupabaseConfig } from "./config";

// NEXT_PUBLIC_ vars are inlined by Next at build time. The browser singleton
// stores the Supabase session in cookies for the upcoming SSR auth work.
export const configuration = readSupabaseConfig();
export const db = configuration.mode === "live"
  ? createBrowserClient<Database>(configuration.url, configuration.key)
  : null;
