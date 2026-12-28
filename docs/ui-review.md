# ViVu mobile-first interface review

## Design decisions

- **Home vs trip:** a trip is explicitly selected via a card or the featured
  trip. The home page does not assume the first trip is selected. In a selected
  trip, five navigation tabs appear; a visible back link returns to the trip
  list. Settings and profile do not show unrelated trip navigation.
- **Account:** the mobile header is a logo and a 46px avatar disclosure.
  Profile, settings, sync information and logout are inside the disclosure.
  Desktop uses the same disclosure at the bottom of the sidebar. It dismisses
  via outside pointer, Escape, focus leaving, or navigation.
- **Home:** active/upcoming/ended trips have separate groups, search and filter
  are adjacent, and the featured trip is not repeated as an ordinary card.
  The featured trip can surface its next scheduled activity.
- **Trip screens:** consistent context header and one main action. Date chips,
  empty states, spending overview, expense rows, member roles, dangerous trip
  actions, album camera toolbar and private preparation/export panels use a
  shared spacing and color system. The camera remains isolated.
- **Forms:** mobile bottom-sheet dialog, scrollable safe-area layout, larger
  input/tap targets, focus management, distinct destructive actions,
  QR invitation and copy fallback. Account/profile and login have clearly
  labeled form hierarchy.

The UI layer uses shared CSS variables in `app/ui.css`, keeping camera and
print rules scoped. No schema, authentication provider, CI/CD or environment
changes are required. The persistent travel cache and Next-integrated history
navigation from PR #18 are retained.

## Reproducible visual regression

Run `npm run test:e2e:production`. Tests use a loopback synthetic Supabase
fixture with the real migration chain and Chromium. The visual review checks
320, 375, 390, 430, 768 and 1280px, representative long display names,
populated and empty states, account disclosure keyboard/outside dismissal,
trip tab context, bottom sheets, itinerary, expenses, members, invite,
album/camera, packing, summary and settings. The browser writes screenshots
at 375 and 1280px into ignored `test-results/ui-review/`.

The existing slow-network navigation regression checks that five tab switches
do not remount the app or trigger additional trip-list/auth/RSC requests,
including while a trip snapshot is deliberately held.

Physical iOS Safari and Android Chrome, the installed PWA, real network
conditions and hosted Google OAuth still require device/production smoke
testing. The fixture never modifies the hosted database.
