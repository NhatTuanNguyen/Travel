// Local-only production browser regression with the synthetic Supabase
// fixture. The build embeds fixture credentials, never hosted credentials.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const mockPort = Number(process.env.VIVU_E2E_SUPABASE_PORT ?? 55431);
if (!Number.isInteger(mockPort) || mockPort < 1024 || mockPort > 65535) {
  throw new Error("Set VIVU_E2E_SUPABASE_PORT to a valid local port.");
}
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + mockPort,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e_fixture",
  NEXT_PUBLIC_GOOGLE_AUTH_ENABLED: "false",
  NEXT_TELEMETRY_DISABLED: "1",
  VIVU_E2E_PRODUCTION: "1",
};
function run(args) {
  const result = spawnSync(process.execPath, args, { env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run([
  "--experimental-strip-types",
  "scripts/check-public-env.mjs",
  "production",
]);
run([resolve("node_modules/next/dist/bin/next"), "build", "--webpack"]);
run([
  resolve("node_modules/@playwright/test/cli.js"),
  "test",
  ...process.argv.slice(2),
]);
console.log(
  "Fixture build complete in .next-e2e (not the default .next deployment build).",
);
