import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Only the latest CI run for a push of this exact main commit qualifies.
// A successful PR, a previous commit, or an older run is not release approval.
export function assertCiReady(payload, sha) {
  if (!/^[a-f0-9]{40}$/.test(sha ?? "") || !Array.isArray(payload?.workflow_runs))
    throw Error("Invalid recent CI response or main commit.");
  const runs = payload.workflow_runs
    .filter((run) => run?.head_sha === sha && run.event === "push" && run.head_branch === "main")
    .sort((a, b) => b.id - a.id);
  const latest = runs[0];
  if (!latest || !Number.isSafeInteger(latest.id) || latest.status !== "completed" || latest.conclusion !== "success") {
    throw Error("CI for this main commit has not passed. Wait for ViVu CI (push main) to succeed, then run CD again.");
  }
  return latest.id;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const id = assertCiReady(JSON.parse(readFileSync(0, "utf8")), process.argv[2]);
    console.log(`CI passed for current main commit (run ${id}).`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
