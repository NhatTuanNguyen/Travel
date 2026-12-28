import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { createAuthDeadlineFetch } from "../app/lib/supabase/auth-fetch.ts";

const mockKey = "sb_publishable_auth_timeout_fixture";
const email = "timeout@example.invalid";
const password = "Fixture-only-password!";
const user = {
  id: "00000000-0000-4000-8000-000000000321",
  email,
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
function sessionResponse() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: [
      "eyJhbGciOiJIUzI1NiJ9",
      Buffer.from(
        JSON.stringify({
          sub: user.id,
          aud: "authenticated",
          exp,
          role: "authenticated",
        }),
      ).toString("base64url"),
      "synthetic",
    ].join("."),
    refresh_token: "fixture-refresh-only",
    expires_at: exp,
    expires_in: 3600,
    token_type: "bearer",
    user,
  };
}
const headers = {
  "content-type": "application/json",
  "x-supabase-api-version": "2024-01-01",
};
function writeJSON(res, status, body) {
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}
async function fixture(handler, work) {
  const server = createServer((req, res) => {
    req.resume();
    handler(req, res);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    return await work(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}
function authClient(url, fetcher) {
  return createClient(url, mockKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    ...(fetcher ? { global: { fetch: fetcher } } : {}),
  });
}
// Test-harness watchdog only, not an application-side race. It prevents a
// failing regression test from leaving the local fixture open forever.
async function within(promise, timeoutMs = 8000) {
  const timer = new AbortController();
  try {
    return await Promise.race([
      promise,
      delay(timeoutMs, undefined, { signal: timer.signal }).then(() => {
        throw new Error("Auth fixture result did not settle");
      }),
    ]);
  } finally {
    timer.abort();
  }
}

test("unmodified installed Auth SDK leaves a stalled password fetch pending", async () => {
  const seen = Promise.withResolvers();
  await fixture(
    (req, res) => {
      assert.match(req.url, /\/auth\/v1\/token\?grant_type=password/);
      seen.resolve(res);
    },
    async (url) => {
      const client = authClient(url);
      const signingIn = client.auth.signInWithPassword({ email, password });
      const heldResponse = await within(seen.promise);
      const stillPending = await Promise.race([
        signingIn.then(() => false),
        delay(100, true),
      ]);
      assert.equal(stillPending, true);
      writeJSON(heldResponse, 400, {
        code: "invalid_credentials",
        message: "fixture",
      });
      const result = await within(signingIn);
      assert.equal(result.error.code, "invalid_credentials");
    },
  );
});

test("password timeout aborts the real Auth SDK fetch without a late local session or retry", async () => {
  let calls = 0;
  let heldResponse;
  await fixture(
    (req, res) => {
      assert.match(req.url, /\/auth\/v1\/token\?grant_type=password/);
      calls++;
      heldResponse = res; // no response headers until after the deadline
    },
    async (url) => {
      const client = authClient(url, createAuthDeadlineFetch(url, 1000));
      const result = await within(
        client.auth.signInWithPassword({ email, password }),
      );
      assert.equal(result.error.name, "AuthRetryableFetchError");
      assert.equal(result.error.status, 0);
      assert.equal(result.data.session, null);
      assert.equal(calls, 1);
      // The remote operation may succeed after cancellation; its late response
      // must not update the local SDK session or trigger an automatic retry.
      assert.ok(heldResponse);
      if (!heldResponse.destroyed)
        writeJSON(heldResponse, 200, sessionResponse());
      await delay(50);
      const session = await client.auth.getSession();
      assert.equal(session.data.session, null);
      assert.equal(calls, 1);
    },
  );
});

test("OTP timeout covers a response body that stalls after headers", async () => {
  let calls = 0;
  let bodyStarted = false;
  await fixture(
    (req, res) => {
      assert.match(req.url, /\/auth\/v1\/otp/);
      calls++;
      res.writeHead(200, headers);
      res.write('{"partial":');
      bodyStarted = true;
    },
    async (url) => {
      const client = authClient(url, createAuthDeadlineFetch(url, 1000));
      const result = await within(client.auth.signInWithOtp({ email }));
      assert.equal(bodyStarted, true);
      assert.equal(result.error.name, "AuthRetryableFetchError");
      assert.equal(result.error.status, 0);
      assert.equal(result.data.session, null);
      assert.equal(calls, 1);
    },
  );
});

test("successful native auth response preserves the SDK's normal local session semantics", async () => {
  await fixture(
    (req, res) => {
      assert.match(req.url, /\/auth\/v1\/token\?grant_type=password/);
      writeJSON(res, 200, sessionResponse());
    },
    async (url) => {
      const client = authClient(url, createAuthDeadlineFetch(url, 2000));
      const result = await within(
        client.auth.signInWithPassword({ email, password }),
      );
      assert.equal(result.error, null);
      assert.equal(result.data.user.id, user.id);
      const stored = await client.auth.getSession();
      assert.equal(stored.data.session.user.id, user.id);
      assert.equal(
        stored.data.session.access_token,
        result.data.session.access_token,
      );
    },
  );
});

test("deadline fetch preserves caller abort and does not modify non-auth or external fetches", async () => {
  const origin = "https://fixture.supabase.co";
  const calls = [];
  const original = async (input, init) => {
    calls.push({ input, init });
    return new Response("{}");
  };
  const wrapped = createAuthDeadlineFetch(origin, 1000, original);
  const parent = new AbortController();
  const uploadOptions = { method: "POST", signal: parent.signal };
  for (const url of [
    `${origin}/storage/v1/object/bucket`,
    `${origin}/rest/v1/travel`,
    "https://other.example/auth/v1/token",
    `${origin}/auth/v10/token`,
  ]) {
    await wrapped(url, uploadOptions);
    assert.equal(calls.at(-1).init, uploadOptions);
  }
  const request = new Request(`${origin}/auth/v1/user`, {
    signal: parent.signal,
  });
  await wrapped(request);
  assert.equal(calls.at(-1).init.cache, "no-store");
  await wrapped(`${origin}/auth/v1/user`, { cache: "force-cache" });
  assert.equal(calls.at(-1).init.cache, "no-store");
  const authSignal = calls.at(-2).init.signal;
  assert.notEqual(authSignal, request.signal);
  assert.equal(authSignal.aborted, false);
  parent.abort();
  assert.equal(authSignal.aborted, true);
});

test("older-browser abort-controller fallback still expires after headers have resolved", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");
  Object.defineProperty(AbortSignal, "timeout", {
    value: undefined,
    configurable: true,
  });
  try {
    let signal;
    const origin = "https://fixture.supabase.co";
    const fetcher = async (_, init) => {
      signal = init.signal;
      return new Response("{}"); // fetch headers resolved immediately
    };
    const wrapped = createAuthDeadlineFetch(origin, 30, fetcher);
    await wrapped(origin + "/auth/v1/otp");
    assert.equal(signal.aborted, false);
    await delay(60);
    assert.equal(signal.aborted, true);
  } finally {
    Object.defineProperty(AbortSignal, "timeout", descriptor);
  }
});
