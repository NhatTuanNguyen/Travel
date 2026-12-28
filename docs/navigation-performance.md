# Navigation and mobile regression guard

## Root cause

The catch-all page mounted the entire `Travel` component (including
`useTravel`) again when a URL segment changed. Reusing a React key did not
preserve state across a Next.js page boundary. This caused the full-trip
loading screen, repeated authentication and trip-list requests, and a layout
flash. The account header also rendered the settings link inline with the
display name without spacing.

## Design

- The `(travel)` route-group layout owns the persistent client shell and the
  verified, account-scoped in-memory trip cache; the server page still validates
  deep links and the existing proxy protects fresh navigations.
- `TravelLink` uses Next's supported native History API for known client-rendered
  travel destinations. Browser back/forward, modified clicks/new tabs and
  refreshable URLs are preserved. Unknown paths use normal Next navigation.
- Switching tabs within one trip does not rerun the trip effect, recreate the
  Realtime subscription, or issue a new trip-list or auth request. Opening
  another trip revalidates in the background, using a conditional snapshot
  while the list is fresh. Focus, polling and Realtime still refresh data.
- Initial load, an uncached destination, and feature-specific album/checklist
  requests still show scoped loading states. Data is not put into persistent
  browser storage in live mode. Account changes and sign-out clear the cache;
  server APIs continue to enforce the same authorization and RLS.
- Mobile account actions, safe areas and bottom navigation have explicit,
  bounded layout and touch targets.

## Regression checks

`npm test`, `npm run lint`, and `npm run test:e2e:production` using the local
Supabase fixture. The navigation test covers 320/375/390/430px, a Vietnamese
display name, blocked trip snapshot response, all five trip tabs, back/forward,
settings, a deep link and sign-out. It asserts no extra list/auth/RSC requests
while switching tabs and no full-page loading or document remount.

The fixture is not a hosted Supabase latency benchmark or a physical iOS or
Android device test.
