import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
const port = Number(process.env.VIVU_BUNDLE_TEST_PORT ?? 3045),
  base = "http://127.0.0.1:" + port;
const child = spawn(
  process.execPath,
  [
    resolve("node_modules/next/dist/bin/next"),
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: "ignore",
  },
);
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw Error("Production server stopped");
    try {
      if (
        (await fetch(base + "/trips", { signal: AbortSignal.timeout(2000) })).ok
      ) {
        ready = true;
        break;
      }
    } catch {}
    await delay(200);
  }
  assert.ok(ready, "Build the demo app before running this measurement.");
  browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {}),
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === base
      ? route.continue()
      : route.abort(),
  );
  const page = await context.newPage();
  await page.goto(base + "/trips");
  await page.getByRole("heading", { name: /Xin chào, Lan/ }).waitFor();
  await page.waitForTimeout(1200);
  const data = await page.evaluate(() => {
    const unique = new Map(
      performance
        .getEntriesByType("resource")
        .filter((e) => new URL(e.name).pathname.endsWith(".js"))
        .map((e) => [e.name, e]),
    );
    let encoded = 0,
      decoded = 0,
      transfer = 0;
    for (const e of unique.values()) {
      encoded += e.encodedBodySize;
      decoded += e.decodedBodySize;
      transfer += e.transferSize;
    }
    return {
      scripts: unique.size,
      encodedBytes: encoded,
      decodedBytes: decoded,
      transferBytes: transfer,
    };
  });
  console.log(JSON.stringify(data));
} finally {
  await browser?.close();
  child.kill("SIGTERM");
  if (child.exitCode === null)
    await Promise.race([once(child, "exit"), delay(5000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
}
