import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionPoolerConnectionString } from "../scripts/supabase-pooler-url.mjs";

const example = {
  SUPABASE_POOLER_HOST: "aws-0-eu-west-1.pooler.supabase.com",
  SUPABASE_PROJECT_ID: "abcdefghijklmnopqrst",
  SUPABASE_DB_PASSWORD: "p@ss:/?#[]%+ spaced 🔒",
};

test("builds an IPv4 session pooler URL with correctly encoded credentials", () => {
  const url = new URL(sessionPoolerConnectionString(example));
  assert.equal(url.protocol, "postgresql:");
  assert.equal(url.username, "postgres.abcdefghijklmnopqrst");
  assert.equal(decodeURIComponent(url.password), example.SUPABASE_DB_PASSWORD);
  assert.equal(url.hostname, example.SUPABASE_POOLER_HOST);
  assert.equal(url.port, "5432");
  assert.equal(url.pathname, "/postgres");
  assert.equal(url.searchParams.get("sslmode"), "require");
});

test("does not accept a non-Supabase host, URL, port, or credential injection", () => {
  for (const host of ["evil.example.com", "https://aws-0.pooler.supabase.com", "aws-0.pooler.supabase.com:6543", "aws-0.pooler.supabase.com@evil.example.com"]) {
    assert.throws(() => sessionPoolerConnectionString({...example, SUPABASE_POOLER_HOST:host}), /hostname only/);
  }
});

test("requires a valid reference and nonempty password", () => {
  assert.throws(() => sessionPoolerConnectionString({...example, SUPABASE_PROJECT_ID:"wrong/user"}), /project reference/);
  assert.throws(() => sessionPoolerConnectionString({...example, SUPABASE_DB_PASSWORD:""}), /PASSWORD/);
});
