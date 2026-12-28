# ViVu — Review and staging rollout

This guide assumes current main contains Phase 3 PR #2 and the staging project has migrations 001–003. **Do not merge PRs blindly or apply the migration chain to real production data.** The following changes were implemented and tested offline; hosted SMTP/OAuth/Realtime/Storage and physical phone checks remain.

## Stacked PRs (review in order)

| PR | Purpose | New migration before deploying that PR |
|---|---|---|
| [#3](https://github.com/NhatTuanNguyen/Travel/pull/3) | Auth: OTP, Google, protected pages, profile | None |
| [#4](https://github.com/NhatTuanNguyen/Travel/pull/4) | REST resources and versioned CRUD | 004_rest_operations.sql |
| [#5](https://github.com/NhatTuanNguyen/Travel/pull/5) | RPC authorization, payments, leave, invite limits | 005_authorization.sql |
| [#6](https://github.com/NhatTuanNguyen/Travel/pull/6) | Realtime revision and stale edit protection | 006_realtime.sql |
| [#7](https://github.com/NhatTuanNguyen/Travel/pull/7) | Playwright and SQL test tooling/usability | None |
| [#8](https://github.com/NhatTuanNguyen/Travel/pull/8) | Pose Overlay and private trip album | 007_pose_album.sql |
| [#9](https://github.com/NhatTuanNguyen/Travel/pull/9) | Private packing checklist | 008_packing_checklist.sql |
| [#10](https://github.com/NhatTuanNguyen/Travel/pull/10) | Export itinerary/CSV/PDF print | None |
| [#11](https://github.com/NhatTuanNguyen/Travel/pull/11) | Mobile install metadata, search/filter, lazy map | None |
| [#12](https://github.com/NhatTuanNguyen/Travel/pull/12) | Album restrictive policies, exact money totals | 009_integrity_hardening.sql |
| [#13](https://github.com/NhatTuanNguyen/Travel/pull/13) | Targeted refresh, conditional GET and membership-safe caching | None |
| [#14](https://github.com/NhatTuanNguyen/Travel/pull/14) | Lazy screen/dialog loading and measured initial JS reduction | None |
| [#15](https://github.com/NhatTuanNguyen/Travel/pull/15) | Album refresh, account isolation and preview focus | None |
| [#16](https://github.com/NhatTuanNguyen/Travel/pull/16) | Production-mode browser tests, album access revocation | None |
| [#17](https://github.com/NhatTuanNguyen/Travel/pull/17) | Upgrade regression with existing Phase 3 data and staging safeguards | None |

Each new PR is based on the preceding feature branch, not main, so it shows its own changes. Merge #3 to main first, then retarget #4 to main (GitHub PR Edit base) and verify its diff; repeat in order. Use merge commits to preserve stack ancestry and keep dependent branches until reviewed, rather than squash each parent into an unrelated commit. Review SQL migrations and apply only the ones not yet applied, in numerical order, to `vivu-dev` before the corresponding app version is deployed. Existing Vercel Git integration may deploy after a merge; no new CI/CD configuration was added.

## Upgrade from an existing Phase 3 project

1. Back up the staging database using the project’s available backup/export method, and confirm a restore into a disposable database is possible. Do not experiment with production data.
2. If 001–003 are already applied, **do not run them again**. Review and run only the not-yet-applied files 004–009, in numerical order, in SQL Editor. Each migration is transactional, but the six migrations are separate transactions.
3. Optional read-only check before 009: run [phase3_upgrade_preflight.sql](../supabase/learning/phase3_upgrade_preflight.sql) on staging. Zero reported trips means the financial-exposure preflight passes; non-zero means review the identified staging records before 009. Never change historical amounts to bypass the constraint.
4. If a migration fails, stop, record exactly which file and error failed, and verify the database state. Earlier successfully committed migrations remain applied. Fix the cause on a disposable copy; do not rerun the whole chain, use destructive resets, or run `phase2_rollback.sql` after 004+. That historical script is for learning the Phase 2 rollback only; it drops the relational schema and is not an upgrade rollback.
5. Run the acceptance checks below using staging test accounts. The local `npm run test:db` now seeds real Phase 3 RPC data before applying 004–009, checks exact preservation of old documents/projection/membership/payment history after each migration, verifies old invite access and removal privacy, then verifies a new versioned edit and personal checklist.

## Environment

Use only NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local/Vercel. Do not commit credentials or put service-role keys into public variables. Optional Google flag NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true only after configuring provider in Supabase. For default email OTP, Supabase has a restrictive project-wide email limit; set up custom SMTP or Google provider and exact staging callback URL when ready. No need to re-run 001–003 if already applied manually.

## Quick acceptance checks

1. Account A signs in, creates trip, adds activity and expense. B joins invite, sees data and can edit own expense but not A's; outsider cannot read. Check settlement rounding and stale edit conflict. Confirm Realtime activity update without refresh and removed-member denial.
2. Mobile: open Album → Pose Overlay, confirm camera permission, rear/front switch, touch/lock/flip/opacities, timer and photo preview. Clean photo no overlay; download/share via native UI. Save shows in album; another active member can view. Confirm removed/outsider cannot fetch photo.
3. Checklist entries are private per account; reload and verify sync. Export default itinerary without finance, enable optional print costs, download CSV and verify Vietnamese text. Try Home Screen install, accentless trip search, expense filter and lazy map.
4. Check existing demo data and local photo album still usable without Supabase; no production data touched.
5. On Windows, with Node 22.24 and npm 10.9, run the commands below at the repo root (one by one; stop existing dev server before browser tests):

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run test:db
npm.cmd run test:supabase:http
npm.cmd run test:auth:http
npm.cmd run test:rest:http
npx.cmd playwright install chromium
npm.cmd run test:e2e
npm.cmd run test:e2e:production
npm.cmd run build
```

The production E2E command builds the real Next application with a loopback-only fixture URL and synthetic public key, runs the browser against PGlite-backed mock Auth/PostgREST/Storage, and keeps the fixture build separate in ignored `.next-e2e`. It does not create a CI/CD workflow or deploy. The expanded album test verifies another active member can read the photo, cannot delete the owner’s photo, and receives 404 from the previously valid direct download URL immediately after removal.

For the production demo smoke test build with both Supabase public variables blank, then `npm.cmd run test:pose:demo` (fake camera/local album). The test suite does not contact hosted Supabase or send real email. Real phone/hardware behavior, native share sheet and hosted Realtime/Storage are explicitly not verified by simulated Chromium tests.

CI/CD (new pipeline, deployment automation) is intentionally deferred.
