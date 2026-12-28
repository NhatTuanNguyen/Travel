"use client";
import { KeyRound, Send } from "lucide-react";
import { useRef, useState } from "react";
import { db } from "../lib/storage";
import {
  loginPath,
  passwordAuthErrorMessage,
  safeReturnTo,
  validNewPassword,
} from "../lib/supabase/auth-flow";
import styles from "./Auth.module.css";

export function ResetPassword({ next = "/trips" }: { next?: string }) {
  const destination = safeReturnTo(next);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <main className="auth auth-page">
      <form
        className="auth-card login-card"
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending.current) return;
          const form = new FormData(event.currentTarget);
          const password = String(form.get("password"));
          if (!validNewPassword(password)) {
            setError("Mật khẩu cần tối thiểu 8 ký tự.");
            return;
          }
          if (password !== String(form.get("confirmation"))) {
            setError("Hai mật khẩu không khớp.");
            return;
          }
          pending.current = true;
          setBusy(true);
          setError("");
          try {
            if (!db) throw new Error();
            // No separate password store: Supabase enforces auth and password
            // requirements on this session, including recovery/reauthentication.
            const { error } = await db.auth.updateUser({ password });
            if (error) {
              setError(passwordAuthErrorMessage(error, "reset"));
              return;
            }
            location.replace(destination);
          } catch {
            setError("Không thể kết nối dịch vụ đăng nhập. Vui lòng thử lại.");
          } finally {
            pending.current = false;
            setBusy(false);
          }
        }}
      >
        <div className="login-brand">
          <span>
            <Send />
          </span>
          ViVu
        </div>
        <h1>Đặt mật khẩu mới</h1>
        <p>Chọn một mật khẩu mạnh để bảo vệ tài khoản của bạn.</p>
        <label>
          Mật khẩu mới
          <input
            name="password"
            aria-label="Mật khẩu mới"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={256}
            required
            aria-describedby="reset-password-help"
          />
          <small id="reset-password-help" className={styles.fieldHint}>
            Tối thiểu 8 ký tự.
          </small>
        </label>
        <label>
          Nhập lại mật khẩu mới
          <input
            name="confirmation"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={256}
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>
          {busy ? "Đang lưu…" : "Lưu mật khẩu mới"}
        </button>
        <button
          type="button"
          className={styles.textButton}
          disabled={busy}
          onClick={async () => {
            if (pending.current) return;
            pending.current = true;
            setBusy(true);
            setError("");
            try {
              if (!db) throw new Error();
              const { error } = await db.auth.signOut({ scope: "local" });
              if (error) throw error;
              location.replace(loginPath(destination));
            } catch {
              setError("Không thể đăng xuất. Vui lòng thử lại.");
            } finally {
              pending.current = false;
              setBusy(false);
            }
          }}
        >
          Hủy và quay lại đăng nhập
        </button>
        <small className={styles.securityNote}>
          <KeyRound aria-hidden="true" /> Không chia sẻ mật khẩu với bất kỳ ai.
        </small>
      </form>
    </main>
  );
}
