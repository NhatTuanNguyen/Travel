import { readdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const baseline = [
  "001_travel.sql", "002_legacy_payment_guard.sql",
  "003_relational_shadow.sql", "004_rest_operations.sql",
  "005_authorization.sql", "006_realtime.sql",
  "007_pose_album.sql", "008_packing_checklist.sql",
  "009_integrity_hardening.sql",
];
export function orderedMigrationFiles(names) {
  const files = names.filter(name => /\.sql$/i.test(name)).sort();
  if (files.length < baseline.length || baseline.some((name, i) => files[i] !== name)) {
    throw new Error("The original migration files 001-009 must remain unchanged and in order.");
  }
  for (let i = 0; i < files.length; i++) {
    const version = String(i+1).padStart(3,"0");
    if (!new RegExp(`^${version}_[a-z0-9_]+\\.sql$`).test(files[i])) {
      throw new Error("Migration filenames must use the next consecutive version: " + version);
    }
  }
  return files;
}
export async function listMigrationFiles(directory = new URL("../supabase/migrations/", import.meta.url)) {
  const items = await readdir(directory, { withFileTypes: true });
  if (items.some(item => /\.sql$/i.test(item.name) && !item.isFile())) {
    throw new Error("Migration SQL entries must be regular files.");
  }
  return orderedMigrationFiles(items.map(item => item.name));
}
export function planPendingMigrations(names, remoteVersions) {
  const files = orderedMigrationFiles(names);
  const versions = files.map(file => file.split("_",1)[0]);
  if (remoteVersions.length < baseline.length) {
    throw new Error("Remote baseline 001-009 is missing; do not replay historical migrations.");
  }
  if (remoteVersions.length > versions.length || remoteVersions.some((version,i) => version !== versions[i])) {
    throw new Error("Remote migration history is not a prefix of the repository migration chain.");
  }
  return files.slice(remoteVersions.length);
}
export function parseVersionCsv(csv) {
  const lines = csv.trim().split(/\r?\n/);
  if (!/^"?version"?$/.test(lines.shift() ?? "")) {
    throw new Error("Unexpected migration history CSV header.");
  }
  return lines.map(line => {
    const version = line.trim().replace(/^"(.*)"$/, "$1");
    if (!/^\d{3,}$/.test(version)) throw new Error("Invalid version in migration history.");
    return version;
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const history = parseVersionCsv(await readFile(process.argv[2], "utf8"));
    for (const file of planPendingMigrations(await listMigrationFiles(), history)) console.log(file);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
