import { pathToFileURL } from "node:url";

export function sessionPoolerConnectionString(env = process.env) {
  const host = env.SUPABASE_POOLER_HOST?.trim();
  const ref = env.SUPABASE_PROJECT_ID?.trim();
  const password = env.SUPABASE_DB_PASSWORD;
  if (!host || !/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host)) {
    throw new Error("Set SUPABASE_POOLER_HOST to the Supabase Session pooler hostname only.");
  }
  if (!ref || !/^[a-z0-9]{20}$/.test(ref)) {
    throw new Error("Set SUPABASE_PROJECT_ID to the 20-character project reference.");
  }
  if (typeof password !== "string" || password.length === 0) {
    throw new Error("Set the production SUPABASE_DB_PASSWORD secret.");
  }
  return `postgresql://postgres.${ref}:${encodeURIComponent(password)}@${host}:5432/postgres?sslmode=require`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(sessionPoolerConnectionString());
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
