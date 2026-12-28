import { test } from "node:test";
import assert from "node:assert/strict";
import { orderedMigrationFiles, listMigrationFiles, planPendingMigrations, parseVersionCsv } from "../scripts/migration-files.mjs";

const baseline = [
  "001_travel.sql", "002_legacy_payment_guard.sql",
  "003_relational_shadow.sql", "004_rest_operations.sql",
  "005_authorization.sql", "006_realtime.sql",
  "007_pose_album.sql", "008_packing_checklist.sql",
  "009_integrity_hardening.sql",
];
const versions = baseline.map(file => file.split("_", 1)[0]);

test("discovers all SQL files in order and preserves baseline", async () => {
  assert.deepEqual((await listMigrationFiles()).slice(0,9),baseline);
  assert.deepEqual(orderedMigrationFiles([...baseline,"011_other.sql","010_add_feature.sql"].reverse()),
    [...baseline,"010_add_feature.sql","011_other.sql"]);
});
test("rejects duplicate versions, gaps, renamed baseline and invalid filenames", () => {
  for (const names of [
    [...baseline,"010_a.sql","010_b.sql"],
    [...baseline,"011_b.sql"],
    ["001_renamed.sql",...baseline.slice(1)],
    [...baseline,"010_A.SQL"],
  ]) assert.throws(() => orderedMigrationFiles(names),/Migration filenames|original migration files/);
});
test("no migration runs when history is current; only the suffix is pending", () => {
  assert.deepEqual(planPendingMigrations(baseline,versions),[]);
  assert.deepEqual(planPendingMigrations([...baseline,"010_add.sql","011_more.sql"],versions),["010_add.sql","011_more.sql"]);
  assert.deepEqual(planPendingMigrations([...baseline,"010_add.sql","011_more.sql"],[...versions,"010"]),["011_more.sql"]);
});
test("fails closed for missing baseline, holes, unknown versions and duplicates", () => {
  for (const history of [
    [], versions.slice(0,8), [...versions.slice(0,8),"010"],
    [...versions,"011"], [...versions,"010","010"], [...versions,"999"],
  ]) assert.throws(() => planPendingMigrations([...baseline,"010_add.sql"],history),/baseline|prefix/);
});
test("parses CLI version CSV without dropping leading zeroes", () => {
  assert.deepEqual(parseVersionCsv('version\r\n001\r\n"002"\r\n'), ["001","002"]);
  assert.deepEqual(parseVersionCsv("version\n"),[]);
  assert.throws(() => parseVersionCsv("bad\n001"),/header/);
  assert.throws(() => parseVersionCsv("version\n1"),/Invalid version/);
});
