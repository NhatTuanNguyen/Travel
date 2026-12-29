import { useEffect, useState } from "react";
import { getDemoTrip, DemoRequestError } from "../lib/demo-trip/client";
import { DEMO_CHANGED } from "../lib/demo-trip/invalidation";
import type { DemoTemplateRecord } from "../lib/demo-trip/model";

const REFRESH_MS = 120_000;
type Result = {
  user: string;
  record: DemoTemplateRecord | null;
  error: string;
};

// One account-owned instance shared by Home and the demo. A second visit
// does not remount it or fetch the same template again.
export function useDemoTrip(user: string, enabled = true) {
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!user || !enabled) return;
    let active = true;
    let pending = false;
    let queued = false;
    let lastRead = 0;
    const refresh = (force = false) => {
      if (!active || (!force && (document.visibilityState === "hidden" || Date.now() - lastRead < REFRESH_MS))) return;
      if (pending) { if (force) queued = true; return; }
      pending = true;
      void getDemoTrip(user)
        .then((record) => {
          if (active) setResult({ user, record, error: "" });
        })
        .catch((e) => {
          if (!active) return;
          setResult((previous) => ({
            user,
            record: e instanceof DemoRequestError && e.status === 401 ? null : previous?.user === user ? previous.record : null,
            error: e instanceof Error ? e.message : "Không thể tải mẫu.",
          }));
        })
        .finally(() => {
          lastRead = Date.now();
          pending = false;
          if (queued) { queued = false; refresh(true); }
        });
    };
    refresh(true);
    const focus = () => refresh();
    const invalidate = () => refresh(true);
    const timer = window.setInterval(focus, REFRESH_MS);
    window.addEventListener("focus", focus);
    window.addEventListener(DEMO_CHANGED, invalidate);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", focus);
      window.removeEventListener(DEMO_CHANGED, invalidate);
    };
  }, [user, enabled, attempt]);
  const current = enabled && result?.user === user ? result : undefined;
  return {
    record: current?.record ?? null,
    failed: current?.error ?? "",
    loading: enabled && !current,
    reload: () => setAttempt((n) => n + 1),
  };
}
