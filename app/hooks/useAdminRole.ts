import { useEffect, useState } from "react";
import { cachedAdminRole, denyAdminRole, preloadAdminRole, ROLE_HINT_TTL_MS } from "../lib/admin/role-hint";
import { ADMIN_ACCESS_LOST } from "../lib/admin/client";

export function useAdminRoleState(accountId: string, enabled: boolean) {
  const [state, setState] = useState(() => ({
    accountId,
    allowed: enabled ? cachedAdminRole(accountId) : undefined,
  }));
  useEffect(() => {
    if (!enabled || !accountId) return;
    let active = true;
    let epoch = 0;
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      const attempt = ++epoch;
      void preloadAdminRole(accountId).then((value) => {
        if (active && attempt === epoch) setState({ accountId, allowed: value });
      });
    };
    const accessLost = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== accountId) return;
      epoch++;
      denyAdminRole(accountId);
      setState({ accountId, allowed: false });
    };
    refresh();
    const timer = window.setInterval(refresh, ROLE_HINT_TTL_MS);
    window.addEventListener("focus", refresh);
    window.addEventListener(ADMIN_ACCESS_LOST, accessLost);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(ADMIN_ACCESS_LOST, accessLost);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [accountId, enabled]);
  if (!enabled) return false;
  return state.accountId === accountId ? state.allowed ?? cachedAdminRole(accountId) : cachedAdminRole(accountId);
}

export function useAdminRole(accountId: string, enabled: boolean) {
  return useAdminRoleState(accountId, enabled) === true;
}
