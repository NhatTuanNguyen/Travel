import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";
import { readSupabaseConfig } from "./config";
import { createAuthDeadlineFetch } from "./auth-fetch";
import { WRITE_DEADLINE_MS } from "../api/deadline";

// NEXT_PUBLIC_ vars are inlined by Next at build time. The browser singleton
// stores the Supabase session in cookies for SSR auth and the refresh proxy.
export const configuration = readSupabaseConfig();
export const db =
  configuration.mode === "live"
    ? createBrowserClient<Database>(configuration.url, configuration.key, {
        global: {
          fetch: createAuthDeadlineFetch(configuration.url, WRITE_DEADLINE_MS),
        },
      })
    : null;
