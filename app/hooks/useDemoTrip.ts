import { useEffect, useState } from "react";
import { getDemoTrip } from "../lib/demo-trip/client";
import type { DemoTemplateRecord } from "../lib/demo-trip/model";

type Result = {
  user: string;
  record: DemoTemplateRecord | null;
  error: string;
};

export function useDemoTrip(user: string, enabled = true) {
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!user || !enabled) return;
    let active = true;
    let epoch = 0;
    const refresh = () => {
      const current = ++epoch;
      void getDemoTrip(user)
        .then((record) => {
          if (active && current === epoch)
            setResult({ user, record, error: "" });
        })
        .catch((e) => {
          if (active && current === epoch)
            setResult({
              user,
              record: null,
              error: e instanceof Error ? e.message : "Không thể tải mẫu.",
            });
        });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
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
