"use client";
import { Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { db } from "../lib/storage";
import {
  authErrorMessage,
  OTP_RESEND_SECONDS,
  safeReturnTo,
} from "../lib/supabase/auth-flow";

export function Login({
  next = "/trips",
  callbackFailed = false,
}: {
  next?: string;
  callbackFailed?: boolean;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState(
    callbackFailed ? "Không thể đăng nhập Google. Hãy thử lại." : "",
  );
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [deadline, setDeadline] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const tick = () =>
      setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [deadline]);

  const run = async (work: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vui lòng thử lại.");
    } finally {
      setBusy(false);
      pending.current = false;
    }
  };
  const send = async (address: string) => {
    if (!db) throw Error("Supabase chưa được cấu hình.");
    if (Date.now() < deadline) return;
    const { error } = await db.auth.signInWithOtp({ email: address });
    const retrySeconds =
      error?.code === "over_email_send_rate_limit" ? 3600 : OTP_RESEND_SECONDS;
    setDeadline(Date.now() + retrySeconds * 1000);
    setSeconds(retrySeconds);
    if (error) throw Error(authErrorMessage(error));
    setEmail(address);
  };

  return (
    <main className="auth auth-page">
      <form
        className="auth-card login-card"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          void run(async () => {
            if (!email) return send(String(form.get("email")).trim());
            if (!db) throw Error("Supabase chưa được cấu hình.");
            const token = String(form.get("code")).trim().replace(/\s/g, "");
            if (!/^\d{6,10}$/.test(token))
              throw Error("Vui lòng nhập mã OTP từ email.");
            const { error } = await db.auth.verifyOtp({
              email,
              token,
              type: "email",
            });
            if (error) throw Error(authErrorMessage(error));
            location.replace(safeReturnTo(next));
          });
        }}
      >
        <div className="login-brand">
          <span>
            <Send />
          </span>
          ViVu
        </div>
        <h1>{email ? "Xác nhận email" : "Chào mừng đến ViVu"}</h1>
        <p>
          {email
            ? "Nhập mã để tiếp tục chuyến đi của bạn."
            : "Đăng nhập hoặc tạo tài khoản để lên kế hoạch cùng bạn bè."}
        </p>
        {next.startsWith("/invite/") && (
          <p>Bạn sẽ quay lại lời mời sau khi đăng nhập.</p>
        )}
        {email ? (
          <label>
            Mã gửi đến {email}
            <input
              key="code"
              name="code"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={12}
            />
          </label>
        ) : (
          <label>
            Email
            <input
              key="email"
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button disabled={busy || (!email && seconds > 0)}>
          {busy
            ? "Đang xử lý…"
            : email
              ? "Đăng nhập"
              : seconds > 0
                ? `Thử lại sau ${seconds} giây`
                : "Gửi mã đăng nhập"}
        </button>
        {email && (
          <>
            <button
              type="button"
              className="light"
              disabled={busy || seconds > 0}
              onClick={() => void run(() => send(email))}
            >
              {seconds > 0 ? `Gửi lại mã sau ${seconds} giây` : "Gửi lại mã"}
            </button>
            <button
              type="button"
              className="light"
              disabled={busy}
              onClick={() => {
                setEmail("");
                setError("");
              }}
            >
              Đổi email
            </button>
          </>
        )}
        {process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true" && (
          <button
            type="button"
            className="light"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (!db) throw Error("Supabase chưa được cấu hình.");
                const redirectTo = new URL("/auth/callback", location.origin);
                // Keep the invite token in a same-origin cookie, not the provider URL.
                document.cookie =
                  "vivu-oauth-next=" +
                  encodeURIComponent(safeReturnTo(next)) +
                  "; Path=/auth/callback; Max-Age=600; SameSite=Lax" +
                  (location.protocol === "https:" ? "; Secure" : "");
                const { error } = await db.auth.signInWithOAuth({
                  provider: "google",
                  options: { redirectTo: redirectTo.toString() },
                });
                if (error) throw Error(authErrorMessage(error));
              })
            }
          >
            Tiếp tục với Google
          </button>
        )}
        <small>Không chia sẻ mã đăng nhập với bất kỳ ai.</small>
      </form>
    </main>
  );
}
