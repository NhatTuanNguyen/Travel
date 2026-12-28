"use client";

import { KeyRound, Mail, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { db } from "../lib/storage";
import {
  authErrorMessage,
  emailVerificationAccepted,
  OTP_RESEND_SECONDS,
  otpCooldownDeadline,
  passwordAuthErrorMessage,
  resetPasswordPath,
  safeReturnTo,
  validNewPassword,
} from "../lib/supabase/auth-flow";
import styles from "./Auth.module.css";

type Mode = "password" | "signup" | "forgot" | "verify";
type VerificationType = "email" | "signup" | "recovery";
type Verification = { email: string; type: VerificationType };

class UserFacingError extends Error {}

function callbackUrl(next: string) {
  // Keep invitation tokens out of provider URLs. All mail and OAuth flows
  // reuse the already allowlisted same-origin PKCE callback.
  document.cookie =
    "vivu-oauth-next=" +
    encodeURIComponent(safeReturnTo(next)) +
    "; Path=/auth/callback; Max-Age=600; SameSite=Lax" +
    (location.protocol === "https:" ? "; Secure" : "");
  return new URL("/auth/callback", location.origin).toString();
}

function verificationHint(type: VerificationType) {
  if (type === "signup")
    return "Nếu có thể đăng ký bằng email này, bạn sẽ nhận được mã xác nhận. Nếu đã có tài khoản, hãy đăng nhập hoặc đặt lại mật khẩu.";
  if (type === "recovery")
    return "Nếu có tài khoản liên kết với email này, bạn sẽ nhận được mã đặt lại mật khẩu.";
  return "Nhập mã được gửi qua email để tiếp tục.";
}

export function Login({
  next = "/trips",
  callbackFailed = false,
}: {
  next?: string;
  callbackFailed?: boolean;
}) {
  const destination = safeReturnTo(next);
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [verification, setVerification] = useState<Verification | null>(null);
  const [error, setError] = useState(
    callbackFailed
      ? "Không thể hoàn tất đăng nhập từ liên kết. Hãy thử lại."
      : "",
  );
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const [deadline, setDeadline] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (remaining === 0) clearInterval(timer);
    }, 1000);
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
      setError(
        e instanceof UserFacingError
          ? e.message
          : "Không thể kết nối dịch vụ đăng nhập. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
      pending.current = false;
    }
  };

  const changeMode = (target: Mode) => {
    setMode(target);
    setVerification(null);
    setError("");
  };
  const requireClient = () => {
    if (!db) throw new UserFacingError("Supabase chưa được cấu hình.");
    return db;
  };
  const requireEmail = () => {
    if (!emailInput.current?.reportValidity()) {
      emailInput.current?.focus();
      throw new UserFacingError("Vui lòng nhập email hợp lệ.");
    }
    return email.trim();
  };
  const preventTooSoon = () => {
    if (seconds > 0)
      throw new UserFacingError("Vui lòng đợi trước khi yêu cầu gửi mã mới.");
  };
  const cooldown = (failure?: { code?: string; status?: number } | null) => {
    // Only successful sends, enumeration-safe responses, and rate limits
    // delay a subsequent request. Validation/network failures remain retryable.
    if (
      failure &&
      !emailVerificationAccepted(failure) &&
      failure.code !== "over_email_send_rate_limit" &&
      failure.code !== "over_request_rate_limit" &&
      failure.status !== 429
    )
      return;
    const delay =
      failure?.code === "over_email_send_rate_limit"
        ? 3600
        : OTP_RESEND_SECONDS;
    setDeadline(otpCooldownDeadline(delay));
    setSeconds(delay);
  };
  const setVerify = (address: string, type: VerificationType) => {
    setVerification({ email: address, type });
    setMode("verify");
  };

  const sendOtp = async (address: string) => {
    preventTooSoon();
    const client = requireClient();
    const { error } = await client.auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: callbackUrl(destination) },
    });
    cooldown(error);
    if (error) throw new UserFacingError(authErrorMessage(error));
    setVerify(address, "email");
  };
  const sendRecovery = async (address: string) => {
    preventTooSoon();
    const client = requireClient();
    const { error } = await client.auth.resetPasswordForEmail(address, {
      redirectTo: callbackUrl(destination),
    });
    cooldown(error);
    if (error && !emailVerificationAccepted(error))
      throw new UserFacingError(authErrorMessage(error));
    setVerify(address, "recovery");
  };
  const resend = async (request: Verification) => {
    if (request.type === "email") return sendOtp(request.email);
    if (request.type === "recovery") return sendRecovery(request.email);
    preventTooSoon();
    const client = requireClient();
    const { error } = await client.auth.resend({
      type: "signup",
      email: request.email,
      options: { emailRedirectTo: callbackUrl(destination) },
    });
    cooldown(error);
    if (error && !emailVerificationAccepted(error))
      throw new UserFacingError(authErrorMessage(error));
  };

  const title =
    mode === "signup"
      ? "Tạo tài khoản"
      : mode === "forgot"
        ? "Quên mật khẩu?"
        : mode === "verify"
          ? "Xác nhận email"
          : "Chào mừng đến ViVu";
  const description =
    mode === "signup"
      ? "Bắt đầu lên kế hoạch cho những chuyến đi của bạn."
      : mode === "forgot"
        ? "Nhập email để nhận mã đặt lại mật khẩu."
        : mode === "verify" && verification
          ? verificationHint(verification.type)
          : "Đăng nhập để lên kế hoạch cùng bạn bè.";
  const submitLabel =
    mode === "signup"
      ? "Đăng ký"
      : mode === "forgot"
        ? "Gửi mã đặt lại"
        : mode === "verify" && verification?.type === "recovery"
          ? "Xác nhận mã"
          : "Đăng nhập";

  return (
    <main className="auth auth-page">
      <form
        key={mode}
        className="auth-card login-card"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          void run(async () => {
            const client = requireClient();
            if (mode === "verify") {
              if (!verification)
                throw new UserFacingError("Hãy yêu cầu mã mới.");
              const token = String(form.get("code")).trim().replace(/\s/g, "");
              if (!/^\d{6,10}$/.test(token))
                throw new UserFacingError("Vui lòng nhập mã OTP từ email.");
              const { data, error } = await client.auth.verifyOtp({
                email: verification.email,
                token,
                type:
                  verification.type === "signup" ? "email" : verification.type,
              });
              if (error) throw new UserFacingError(authErrorMessage(error));
              if (!data.session)
                throw new UserFacingError(
                  "Không thể tạo phiên đăng nhập. Hãy thử lại.",
                );
              location.replace(
                verification.type === "recovery"
                  ? resetPasswordPath(destination)
                  : destination,
              );
              return;
            }

            const address = requireEmail();
            if (mode === "forgot") return sendRecovery(address);
            const password = String(form.get("password"));
            if (mode === "password") {
              const { data, error } = await client.auth.signInWithPassword({
                email: address,
                password,
              });
              if (error)
                throw new UserFacingError(
                  passwordAuthErrorMessage(error, "signin"),
                );
              if (!data.session)
                throw new UserFacingError(
                  "Không thể tạo phiên đăng nhập. Hãy thử lại.",
                );
              location.replace(destination);
              return;
            }

            preventTooSoon();
            if (!validNewPassword(password))
              throw new UserFacingError("Mật khẩu cần tối thiểu 8 ký tự.");
            if (password !== String(form.get("confirmation")))
              throw new UserFacingError("Hai mật khẩu không khớp.");
            const displayName = String(form.get("displayName")).trim();
            const { data, error } = await client.auth.signUp({
              email: address,
              password,
              options: {
                emailRedirectTo: callbackUrl(destination),
                ...(displayName
                  ? { data: { display_name: displayName.slice(0, 80) } }
                  : {}),
              },
            });
            cooldown(error);
            if (error && !emailVerificationAccepted(error))
              throw new UserFacingError(
                passwordAuthErrorMessage(error, "signup"),
              );
            // Hosted projects should require email confirmation. If configured
            // otherwise, Supabase may return a valid session immediately.
            if (data?.session) return location.replace(destination);
            setVerify(address, "signup");
          });
        }}
      >
        <div className="login-brand">
          <span>
            <Send />
          </span>
          ViVu
        </div>
        <h1>{title}</h1>
        <p>{description}</p>
        {destination.startsWith("/invite/") && (
          <p className={styles.inviteHint}>
            Bạn sẽ quay lại lời mời sau khi đăng nhập.
          </p>
        )}

        {mode === "verify" && verification ? (
          <label>
            Mã gửi đến {verification.email}
            <input
              name="code"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={12}
            />
          </label>
        ) : (
          <>
            {mode === "signup" && (
              <label>
                Tên hiển thị (không bắt buộc)
                <input name="displayName" autoComplete="name" maxLength={80} />
              </label>
            )}
            <label>
              Email
              <input
                ref={emailInput}
                name="email"
                type="email"
                autoComplete="username"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {mode !== "forgot" && (
              <label>
                Mật khẩu
                <input
                  name="password"
                  aria-label="Mật khẩu"
                  type="password"
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  minLength={mode === "signup" ? 8 : undefined}
                  maxLength={256}
                  required
                  aria-describedby={
                    mode === "signup" ? "signup-password-help" : undefined
                  }
                />
                {mode === "signup" && (
                  <small id="signup-password-help" className={styles.fieldHint}>
                    Tối thiểu 8 ký tự.
                  </small>
                )}
              </label>
            )}
            {mode === "signup" && (
              <label>
                Nhập lại mật khẩu
                <input
                  name="confirmation"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={256}
                  required
                />
              </label>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          disabled={
            busy || ((mode === "signup" || mode === "forgot") && seconds > 0)
          }
        >
          {busy
            ? "Đang xử lý…"
            : (mode === "signup" || mode === "forgot") && seconds > 0
              ? `Thử lại sau ${seconds} giây`
              : submitLabel}
        </button>

        {mode === "verify" && verification && (
          <>
            <button
              type="button"
              className="light"
              disabled={busy || seconds > 0}
              onClick={() => void run(() => resend(verification))}
            >
              {seconds > 0 ? `Gửi lại mã sau ${seconds} giây` : "Gửi lại mã"}
            </button>
            <button
              type="button"
              className="light"
              disabled={busy}
              onClick={() => {
                if (verification.type === "signup") changeMode("signup");
                else if (verification.type === "recovery") changeMode("forgot");
                else changeMode("password");
              }}
            >
              Đổi email
            </button>
          </>
        )}

        {mode === "password" ? (
          <>
            <div className={styles.authLinks}>
              <button
                type="button"
                className={styles.textButton}
                disabled={busy}
                onClick={() => changeMode("signup")}
              >
                Tạo tài khoản
              </button>
              <button
                type="button"
                className={styles.textButton}
                disabled={busy}
                onClick={() => changeMode("forgot")}
              >
                Quên mật khẩu?
              </button>
            </div>
            <div className={styles.divider}>
              <span>Hoặc đăng nhập bằng</span>
            </div>
            {process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true" && (
              <button
                type="button"
                className={`light ${styles.alternative}`}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const client = requireClient();
                    const { error } = await client.auth.signInWithOAuth({
                      provider: "google",
                      options: { redirectTo: callbackUrl(destination) },
                    });
                    if (error)
                      throw new UserFacingError(authErrorMessage(error));
                  })
                }
              >
                <span className={styles.googleMark} aria-hidden="true">
                  G
                </span>
                Tiếp tục với Google
              </button>
            )}
            <button
              type="button"
              className={`light ${styles.alternative}`}
              disabled={busy || seconds > 0}
              onClick={() => void run(() => sendOtp(requireEmail()))}
            >
              <Mail aria-hidden="true" />
              {seconds > 0
                ? `Gửi lại mã sau ${seconds} giây`
                : "Gửi mã đăng nhập"}
            </button>
          </>
        ) : (
          <button
            type="button"
            className={styles.textButton}
            disabled={busy}
            onClick={() => changeMode("password")}
          >
            Quay lại đăng nhập
          </button>
        )}
        <small className={styles.securityNote}>
          <KeyRound aria-hidden="true" /> Không chia sẻ mật khẩu hoặc mã đăng
          nhập.
        </small>
      </form>
    </main>
  );
}
