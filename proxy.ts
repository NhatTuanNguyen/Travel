import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { readSupabaseConfig } from "./app/lib/supabase/config";
import { loginPath, safeReturnTo } from "./app/lib/supabase/auth-flow";
import {
  createAuthDeadlineFetch,
  SERVER_AUTH_DEADLINE_MS,
} from "./app/lib/supabase/auth-fetch";
import type { Database } from "./app/lib/supabase/database.types";

export async function proxy(request: NextRequest) {
  const config = readSupabaseConfig();
  if (config.mode !== "live") return NextResponse.next();
  const updates = new Map<string, { value: string; options: CookieOptions }>();
  const headers = new Headers();
  const db = createServerClient<Database>(config.url, config.key, {
    global: {
      fetch: createAuthDeadlineFetch(config.url, SERVER_AUTH_DEADLINE_MS),
    },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies, cacheHeaders) {
        for (const { name, value, options } of cookies) {
          request.cookies.set(name, value);
          updates.set(name, { value, options });
        }
        for (const [key, value] of Object.entries(cacheHeaders))
          headers.set(key, value);
      },
    },
  });
  const finish = (response: NextResponse) => {
    for (const [name, { value, options }] of updates)
      response.cookies.set(name, value, options);
    headers.forEach((value, key) => response.headers.set(key, value));
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  };
  const redirect = (path: string) =>
    finish(NextResponse.redirect(new URL(path, request.url)));
  const authPage = ["/login", "/verify-otp"].includes(request.nextUrl.pathname);
  try {
    // Trusted verification at the auth server, not the unverified cookie user.
    const { data, error } = await db.auth.getUser();
    if (
      error &&
      (error.status === undefined || error.status === 0 || error.status >= 500)
    ) {
      return finish(
        new NextResponse(
          "Không thể kết nối dịch vụ đăng nhập. Vui lòng thử lại.",
          { status: 503 },
        ),
      );
    }
    if (error?.status === 429)
      return finish(
        new NextResponse(
          "Dịch vụ đăng nhập đang giới hạn yêu cầu. Vui lòng thử lại sau.",
          { status: 429 },
        ),
      );
    if (!data.user && !authPage) {
      // A stale recovery page must request a new code rather than restore
      // a no-longer-authenticated password-changing session.
      const path =
        request.nextUrl.pathname === "/reset-password"
          ? request.nextUrl.searchParams.get("next")
          : request.nextUrl.pathname;
      return redirect(loginPath(path));
    }
    if (data.user && authPage)
      return redirect(safeReturnTo(request.nextUrl.searchParams.get("next")));
    // Overwrite the internal entry hint; never trust a client-supplied header.
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-vivu-entry-path", request.nextUrl.pathname);
    return finish(NextResponse.next({ request: { headers: requestHeaders } }));
  } catch {
    return finish(
      new NextResponse(
        "Không thể kết nối dịch vụ đăng nhập. Vui lòng thử lại.",
        { status: 503 },
      ),
    );
  }
}

export const config = {
  matcher: [
    "/",
    "/trips/:path*",
    "/demo-trip/:path*",
    "/invite/:path*",
    "/profile",
    "/settings",
    "/feedback",
    "/admin/:path*",
    "/login",
    "/verify-otp",
    "/reset-password",
  ],
};
