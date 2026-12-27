# ViVu — Phase 6 Authorization

Apply `005_authorization.sql` only after migrations 001–004 on staging. Backup before applying to a project with real data. This migration replaces the legacy RPC implementation and adds a private helper; it does not rewrite/delete existing trip or payment data. It must be tested on a staging copy before any production change.

## Defence in depth

- The Next REST handlers verify the bearer identity and enforce input/permissions. The PostgreSQL SECURITY DEFINER function, using a fixed search path and restricted execute grants, independently checks membership and owner privileges. All clients, including old direct RPC callers, are constrained.
- Source table is inaccessible to authenticated clients; the relational projection is SELECT-only under RLS. Unauthorized trip reads return no rows (same result as absent trip); revoked membership cannot read its trip/expenses. Invite tokens are owner-only under RLS.
- Owner may edit expenses but cannot change their existing author, or create a new expense on someone else's behalf. Members can edit only their own expenses; removed members cannot be newly added as payers/sharers. Historical expense information remains editable by authorized users without dropping former members.
- Payments can only be appended one at a time with no unrelated edits, by the debtor or owner, up to the current deterministic debt allocation. The SQL helper computes from the already committed relational shares and settlements while the source row is locked. Existing payment entries cannot be removed/reordered.
- Member removal validates target, cannot remove owner, and revokes the active invitation. Voluntary member leave preserves costs and payment history; the owner must not leave (ownership transfer is deliberately deferred). A still-valid invite can let a voluntary leaver rejoin, while removing a member invalidates the prior invite.
- Invite rotation is capped at five successful rotations per trip per minute, even through direct RPC. New invite timestamps are recorded; unknown historic timestamps remain null. Existing invite remains valid if a sixth request is rejected. Supabase Auth email limits remain separately configurable.
- Public API errors are normalized; SQL internals are not exposed. Rate limits use HTTP 429, version conflicts 409, auth 401/403, expired invites 404.

## Test

Run `node supabase/tests/phase6.mjs` (after installing the isolated PGlite dependency as in Phase 2), plus `npm test`, `npm run lint`, TypeScript, HTTP regressions and build. Tests simulate actual unprivileged PostgreSQL roles, including attacker-crafted direct RPC payloads; they do not touch hosted Supabase.

On staging, use three accounts: owner Lan, member Minh, outsider An. Verify outsider can't list/get or read the projection; a member cannot edit another person's cost, trip settings, remove anyone or create invites; owner cannot forge an author. Verify split rounding and exact/partial repayment, stale changes in two tabs, invalidated invite after removal, voluntary leave and old financial history. Test only expendable data. Verify actual Supabase HTTP statuses and realtime membership changes before shipping.

Note: all write paths still use the legacy JSONB source and transactionally synchronized projection. Future cut-over to normalized writes must preserve these checks.
