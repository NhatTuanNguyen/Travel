import { db } from "../supabase/browser";
import { withRequestDeadline } from "../api/deadline";

// UI visibility only. The authenticated RPC is the authority and never uses
// user_metadata. Keep at most one account's hint in memory; no persistent data.
export const ROLE_HINT_TTL_MS = 60_000;
type Hint = { accountId: string; allowed: boolean; checkedAt: number };
let hint: Hint | undefined;
let pending: { accountId: string; promise: Promise<boolean> } | undefined;

export function cachedAdminRole(accountId: string) {
  return hint?.accountId === accountId ? hint.allowed : undefined;
}

export function denyAdminRole(accountId: string) {
  hint = { accountId, allowed: false, checkedAt: Date.now() };
  pending = undefined;
}

export function clearAdminRole() {
  hint = undefined;
  pending = undefined;
}

export function preloadAdminRole(accountId: string): Promise<boolean> {
  if (!db || !accountId) return Promise.resolve(false);
  if (
    hint?.accountId === accountId &&
    Date.now() - hint.checkedAt < ROLE_HINT_TTL_MS
  )
    return Promise.resolve(hint.allowed);
  if (pending?.accountId === accountId) return pending.promise;
  if (hint?.accountId !== accountId) hint = undefined;
  const client = db;
  const promise = withRequestDeadline(async (signal) => {
    const before = await client.auth.getSession();
    if (before.error || before.data.session?.user.id !== accountId)
      return false;
    const result = await client.rpc("is_vivu_admin", {}).abortSignal(signal);
    // Do not accept a late result from another account after the await.
    const after = await client.auth.getSession();
    return (
      !result.error &&
      result.data === true &&
      !after.error &&
      after.data.session?.user.id === accountId
    );
  }).catch(() => false);
  const entry = { accountId, promise };
  pending = entry;
  void promise.then((allowed) => {
    if (pending !== entry) return;
    hint = { accountId, allowed, checkedAt: Date.now() };
    pending = undefined;
  });
  return promise;
}
