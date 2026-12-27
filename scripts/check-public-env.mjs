// A mistakenly configured secret must fail before Next inlines NEXT_PUBLIC_*.
import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
import { readSupabaseConfig } from "../app/lib/supabase/config.ts";
loadEnvConfig(process.cwd(), process.argv[2] === "development");
const config = readSupabaseConfig();
if (config.mode === "invalid") {
  console.error(config.message);
  process.exitCode = 1;
} else {
  console.log(`ViVu environment: ${config.mode}`);
}
