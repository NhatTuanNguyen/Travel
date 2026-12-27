# ViVu — Phase 8 testing and usability

Dependencies for tests are now pinned in package-lock.json. PGlite is a development dependency, so no isolated install is necessary. Older isolated setups can still override VIVU_PG_TEST_ROOT.

## Run on Windows

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run test:db
npm.cmd run test:auth:http
npm.cmd run test:supabase:http
npm.cmd run test:rest:http
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

Stop other ViVu dev servers first if they use the same checkout.
Playwright uses port 3041 for Next and 55431 for a local-only Auth/PostgREST fixture; override VIVU_E2E_APP_PORT and VIVU_E2E_SUPABASE_PORT if necessary. Test credentials/code are synthetic, never sent to a hosted project. The adapter runs the real migration chain in a disposable PostgreSQL PGlite instance and transactionally sets the user's database role/JWT claim. Browser requests to external maps/weather are blocked.

The browser test exercises real Next pages, OTP login, creating a trip/activity, joining via invite from a second browser context, member permissions, unequal currency rounding, expense entry, repayment, owner removes member, member loses access, and sign-out. It does not validate actual Google, SMTP, or Realtime WebSocket services.

Cloud verification used an actual Chromium 158 binary locally because the standard browser CDN returned 403 in that environment. The normal Playwright install is recommended on your machine. If you already have a compatible browser executable, set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to its path. No alternate browser package is part of this repository.

## UI fixes

- Malformed browser localStorage no longer crashes demo/favorites. Demo keeps a recovery copy of invalid data and reports inability to save.
- Unknown expense categories are counted under Khác instead of disappearing from the totals. Show remaining budget/over-budget status.
- Modal keyboard focus, Escape/Tab trap, aria-modal, visible focus and loading state.

## Remaining QA

Test actual hosted Supabase with multiple accounts after migrations 004–006 and configure OTP/Google as needed. Check touch, accessibility screen reader, responsive widths, browser storage and Lighthouse on target devices. No CI/CD changes in this phase; deployment automation is deliberately deferred.
