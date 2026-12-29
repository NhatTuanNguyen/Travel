"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { db } from "../lib/supabase/browser";
import {
  ADMIN_ACCESS_LOST,
  AdminRequestError,
  adminFetch,
} from "../lib/admin/client";
import { denyAdminRole } from "../lib/admin/role-hint";
import { TravelLink } from "../components/TravelLink";
import { AdminAccount } from "../lib/admin/session";
import styles from "./admin.module.css";

const ROLE_RECHECK_MS = 60_000;

// Server gates direct entry and every privileged RPC. Cached panel state is
// in memory only, scoped to this verified account and never shared with a
// different session. Recheck role periodically and after returning to the tab.
export function AdminSessionGuard({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const [blocked, setBlocked] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const retry = useRef<(() => void) | null>(null);
  useEffect(() => {
    let active = true;
    let changing = false;
    let checking = false;
    let lastCheck = Date.now();
    const block = () => {
      if (!active || changing) return;
      changing = true;
      setBlocked(true);
      // Drop the privileged subtree without navigating away from another
      // workspace that may be active. The server remains the API authority.
      denyAdminRole(userId);
      window.dispatchEvent(new CustomEvent(ADMIN_ACCESS_LOST, { detail: userId }));
    };
    const checkAccount = (id?: string) => {
      if (id !== userId) block();
    };
    const checkRole = async (force = false) => {
      if (
        !active ||
        changing ||
        checking ||
        document.visibilityState === "hidden"
      )
        return;
      if (!force && Date.now() - lastCheck < ROLE_RECHECK_MS) return;
      checking = true;
      try {
        const result = await adminFetch<{ isAdmin: boolean }>(
          userId,
          "/api/admin/session",
        );
        if (!active || changing) return;
        if (result.isAdmin !== true) block();
        else {
          lastCheck = Date.now();
          setUnavailable(false);
        }
      } catch (error) {
        if (!active || changing) return;
        if (
          error instanceof AdminRequestError &&
          [401, 403].includes(error.status)
        )
          block();
        else setUnavailable(true); // fail closed if role cannot be revalidated
      } finally {
        checking = false;
      }
    };
    if (!db) {
      block();
      return;
    }
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((_event, session) =>
      checkAccount(session?.user.id),
    );
    const focus = () => {
      void checkRole();
    };
    retry.current = () => {
      void checkRole(true);
    };
    const accessLost = (event: Event) => {
      if ((event as CustomEvent<string>).detail === userId) block();
    };
    window.addEventListener(ADMIN_ACCESS_LOST, accessLost);
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    const timer = window.setInterval(focus, ROLE_RECHECK_MS);
    return () => {
      active = false;
      retry.current = null;
      clearInterval(timer);
      window.removeEventListener(ADMIN_ACCESS_LOST, accessLost);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
      subscription.unsubscribe();
    };
  }, [userId]);
  if (blocked || unavailable)
    return (
      <main className={styles.denied} role="status">
        <h1>
          {blocked
            ? "Không có quyền quản trị"
            : "Chưa thể xác minh quyền quản trị"}
        </h1>
        <p>
          {blocked
            ? "Quyền quản trị đã thay đổi. Dữ liệu quản trị đã được ẩn."
            : "Dữ liệu đã được ẩn để bảo vệ thông tin. Vui lòng thử lại."}
        </p>
        <TravelLink className="button" href="/trips">Về chuyến đi</TravelLink>
        {unavailable && !blocked && (
          <button onClick={() => retry.current?.()}>Thử lại</button>
        )}
      </main>
    );
  return <AdminAccount.Provider value={userId} key={userId}>{children}</AdminAccount.Provider>;
}
