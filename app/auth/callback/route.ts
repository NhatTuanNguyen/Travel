import { NextRequest, NextResponse } from "next/server";
import { createCookieClient } from "../../lib/supabase/server";
import { loginPath, resetPasswordPath, safeReturnTo } from "../../lib/supabase/auth-flow";

export async function GET(request: NextRequest) {
  const cookie = request.cookies.get("vivu-oauth-next")?.value;
  let next = "/trips";
  try { next = safeReturnTo(cookie ? decodeURIComponent(cookie) : undefined); } catch { /* malformed cookie */ }
  const code = request.nextUrl.searchParams.get("code");
  const go = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url), {
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
    response.cookies.set("vivu-oauth-next", "", { path: "/auth/callback", maxAge: 0, sameSite: "lax" });
    return response;
  };
  if (code) {
    try {
      const db = await createCookieClient();
      const flowId = request.nextUrl.searchParams.get("sb_flow_id");
      const { data, error } = await db.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
      if (!error) {
        // Supabase stores the recovery redirect type with the PKCE verifier,
        // not an untrusted URL parameter. Older SDK typings omit the field.
        const recovery = data && "redirectType" in data && data.redirectType === "recovery";
        return go(recovery ? resetPasswordPath(next) : next);
      }
    } catch {
      // Don't disclose the auth provider's callback error or code.
    }
  }
  return go(loginPath(next, "oauth"));
}
