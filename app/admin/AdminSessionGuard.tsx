"use client";
import { useEffect, useState, type ReactNode } from "react";
import { db } from "../lib/supabase/browser";
import styles from "./admin.module.css";

// Keep account-scoped admin data out of a subsequent account's UI. The
// server verifies the roles; this guard only clears the previous render.
export function AdminSessionGuard({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    let active = true;
    let changing = false;
    const check = (id?: string) => {
      if (!active || changing || id === userId) return;
      changing = true;
      setBlocked(true);
      // A hard navigation discards cached client state and runs the SSR gate.
      window.location.replace("/admin");
    };
    if (!db) {
      check();
      return;
    }
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((_event, session) => check(session?.user.id));
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [userId]);
  if (blocked)
    return (
      <main className={styles.denied} role="status">
        <h1>Phiên đăng nhập đã thay đổi</h1>
        <p>Đang kiểm tra quyền truy cập…</p>
      </main>
    );
  return children;
}
