import { test } from "node:test";
import assert from "node:assert/strict";
import { readSupabaseConfig } from "../app/lib/supabase/config.ts";
import { parseTravelRequest, readBearerToken, rpcErrorStatus, rpcPublicError } from "../app/lib/supabase/travel-request.ts";

const publicKey = "sb_publishable_for_test";
test("blank config uses demo only when both variables are absent", () => {
  assert.deepEqual(readSupabaseConfig("", ""), { mode: "demo" });
  assert.equal(readSupabaseConfig("https://example.supabase.co", "").mode, "invalid");
  assert.equal(readSupabaseConfig("", publicKey).mode, "invalid");
});
test("live config accepts HTTPS project URL and HTTP loopback only", () => {
  assert.deepEqual(readSupabaseConfig(" https://example.supabase.co/ ", publicKey),
    { mode: "live", url: "https://example.supabase.co", key: publicKey });
  assert.equal(readSupabaseConfig("http://localhost:54321", publicKey).mode, "live");
  for (const u of ["no-url", "http://remote.example", "https://foo:bar@example.com",
    "https://example.com/rest/v1", "https://example.com/?secret=bad"]) {
    assert.equal(readSupabaseConfig(u, publicKey).mode, "invalid");
  }
});
test("reject secret and service-role keys, accept legacy anon JWT", () => {
  const jwt = (role) => "header." + Buffer.from(JSON.stringify({role})).toString("base64url") + ".signature";
  assert.equal(readSupabaseConfig("https://example.com", "sb_secret_not_public").mode, "invalid");
  assert.equal(readSupabaseConfig("https://example.com", jwt("service_role")).mode, "invalid");
  assert.equal(readSupabaseConfig("https://example.com", jwt("anon")).mode, "live");
  assert.equal(readSupabaseConfig("https://example.com", "random").mode, "invalid");
});
test("explicit bearer token and known operation only", () => {
  assert.equal(readBearerToken("Bearer token"), "token");
  for (const header of [null, "", "Basic token", "Bearer undefined", "Bearer null", "Bearer a b"]) {
    assert.equal(readBearerToken(header), null);
  }
  assert.deepEqual(parseTravelRequest({op:"list",payload:{}}),{op:"list",payload:{}});
  for(const input of [null,[],{op:"delete",payload:{}},{op:"list"},{op:"list",payload:null},{op:"save",payload:[]}]) {
    assert.equal(parseTravelRequest(input),null);
  }
});
test("preserve auth errors, distinguish unavailable upstream", () => {
  assert.equal(rpcErrorStatus(401),401);
  assert.equal(rpcErrorStatus(403),403);
  assert.equal(rpcErrorStatus(0),503);
  assert.equal(rpcErrorStatus(500),503);
  assert.equal(rpcErrorStatus(400),400);
});

test("public RPC errors hide internals and preserve auth/conflict/limits",()=>{
  assert.equal(rpcPublicError(400,{code:"40001"}).status,409);
  assert.equal(rpcPublicError(400,{code:"42501"}).status,403);
  assert.equal(rpcPublicError(429,{}).status,429);
  assert.equal(rpcPublicError(400,{code:"P0002"}).status,404);
  assert.doesNotMatch(rpcPublicError(400,{message:"secret table SQL internals"}).message,/secret/);
});
