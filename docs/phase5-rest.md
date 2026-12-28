# ViVu — Phase 5 REST API and CRUD

**Before merging/deploying:** apply `supabase/migrations/004_rest_operations.sql` to the staging Supabase database after 001–003. Backup/check the project first. The new endpoints use RPC `get` and `delete`; older migrations do not implement these operations. Do not run migrations against production or rerun 001–003 blindly.

The REST layer verifies the Bearer JWT with Supabase Auth, then invokes the existing SQL RPC using the same user JWT. No service role, no additional grants or exposed schema needed. `public.travel` still enforces membership and locks the source document for mutation; the relational projection remains in the same transaction. `/api/travel` is retained for older clients. The frontend now uses REST for each individual edit in live mode, while demo stays on localStorage.

| Method | Path | Purpose |
|---|---|---|
| GET, POST | /api/trips | List (optional q search), create |
| GET, PATCH, DELETE | /api/trips/:id | Trip, owner settings, delete |
| GET, POST | /api/trips/:id/activities | List/add activities |
| PATCH, DELETE | /api/activities/:id?tripId=:id | Update/delete activity |
| GET, POST | /api/trips/:id/expenses | List/add expenses |
| PATCH, DELETE | /api/expenses/:id?tripId=:id | Update/delete expense |
| GET | /api/trips/:id/balances | Outstanding debts |
| POST | /api/trips/:id/settlements | Record repayment |
| GET | /api/trips/:id/members | Member list |
| DELETE | /api/trips/:id/members/:userId | Remove member (owner only) |
| POST | /api/trips/:id/invites | Generate a new invite |
| GET | /api/invites/:token | Preview invite |
| POST | /api/invites/:token/accept | Accept as authenticated user |
| DELETE | /api/trips/:id/invites/:inviteId | Revoke exact invite, or `current` |

Activity/expense IDs are scoped to a trip by database design. Require `tripId` rather than searching across trips and guessing which record you meant.

## Contracts

- Bearer token, JSON, no-cache. Response `{"data": ...}` or `{"error": "..."}`.
- GET trip and child lists include `ETag: "0"` (the numeric document version). On edits/deletes send the same value as `If-Match: "0"`. Missing: 428; stale: 409. Save RPC also checks version under row lock; two writes cannot overwrite each other. Successful edit returns the canonical updated trip document and its next version. Creation returns 201.
- Date, length, required fields, safe integer VND, unique participants, permissions and settlement amount are validated. Author/owner assigned server-side, not trusted from input. Non-owner expense edits limited to the user's own expense; owner or debtor can record a repayment within the outstanding debt. The UI hides settlement confirmation for other members.
- A trip delete permanently deletes the trip, source doc and projected data in one transaction; UI requires explicit confirmation. Members cannot delete a trip. Revoking an exact old invite token does not accidentally revoke a replacement.
- Direct legacy RPC callers still need further business-rule hardening (Phase 6). REST validation is not a replacement for enforcing invariants in the database. The legacy API remains available so current deployments are not broken.

## Test safely

```powershell
npm.cmd test
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run test:rest:http
npm.cmd run test:supabase:http
npm.cmd run test:auth:http
npm.cmd run build
npm.cmd install --prefix .tools/phase2 --no-save @electric-sql/pglite@0.6.4
node supabase/tests/phase2.mjs
node supabase/tests/phase5.mjs
```

HTTP mocks use loopback only. PostgreSQL tests run on disposable PGlite databases and do not touch the hosted project.

Staging review after applying 004: test with owner and a member in different browsers, outsider denied. Create a test trip, add/edit/remove activities and expenses, invite/member removal, balances/repayment and stale-version conflict in two tabs. Delete only an expendable test trip and confirm projected rows cascade. Test existing data before promoting.
