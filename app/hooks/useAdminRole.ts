import { useEffect, useState } from "react";
import {
  cachedAdminRole,
  preloadAdminRole,
  ROLE_HINT_TTL_MS,
} from "../lib/admin/role-hint";

export function useAdminRole(accountId: string, enabled: boolean) {
  const [allowed, setAllowed] = useState(
    () => enabled && cachedAdminRole(accountId),
  );
  useEffect(() => {
    if (!enabled || !accountId) return;
    let active = true;
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      void preloadAdminRole(accountId).then((value) => {
        if (active) setAllowed(value);
      });
    };
    refresh();
    const timer = window.setInterval(refresh, ROLE_HINT_TTL_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [accountId, enabled]);
  return enabled && allowed;
}
