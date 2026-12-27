import { useState, ReactNode } from "react";
import { db } from "../lib/storage";
import type { Run } from "../hooks/useTravel";
export function Login({
  warning,
  busy,
  run,
}: {
  warning: ReactNode;
  busy: boolean;
  run: Run;
}) {
  const [email, setEmail] = useState("");
  return (
    <main className="auth">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(async () => {
            if (!email) {
              const address = String(f.get("email"));
              const { error } = await db!.auth.signInWithOtp({
                email: address,
              });
              if (error) throw Error(error.message);
              setEmail(address);
            } else {
              const { error } = await db!.auth.verifyOtp({
                email,
                token: String(f.get("code")),
                type: "email",
              });
              if (error) throw Error(error.message);
              location.reload();
            }
          });
        }}
      >
        <h1>ViVu</h1>
        {email ? (
          <label>
            Mã gửi đến {email}
            <input key="code" name="code" required />
          </label>
        ) : (
          <label>
            Email
            <input key="email" name="email" type="email" required />
          </label>
        )}
        {warning}
        <button disabled={busy}>
          {email ? "Đăng nhập" : "Gửi mã đăng nhập"}
        </button>
        {email && (
          <button type="button" className="light" onClick={() => setEmail("")}>
            Đổi email
          </button>
        )}
      </form>
    </main>
  );
}
