import { test, expect } from "@playwright/test";

test("login and API responses prevent framing and MIME sniffing without denying the app camera", async ({
  request,
}) => {
  for (const path of ["/login", "/api/trips"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(path === "/login" ? 200 : 401);
    const headers = response.headers();
    expect(headers["x-powered-by"]).toBeUndefined();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'",
    );
    expect(headers["content-security-policy"]).toContain("base-uri 'self'");
    expect(headers["permissions-policy"]).toContain("camera=(self)");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["cache-control"]).toContain("no-store");
  }
});
