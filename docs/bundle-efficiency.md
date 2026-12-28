# Initial JavaScript efficiency

The dashboard remains statically imported. Other screens and dialogs load on
demand, including the charts, camera, album, and QR code. Camera, album and
dialog components are client-only. Expense categories are imported from the
data module instead of loading the chart implementation. No APIs, migrations,
or deployment workflows change.

## Measured cold dashboard load

Production demo build, same Chromium executable (mobile viewport 390 × 844,
fresh context, external requests blocked), same local server and measurement
window. The measurement counts unique initial JavaScript resources after the
dashboard appears; it does not measure user-perceived latency.

| Metric | Before (PR #13) | After | Reduction |
|---|---:|---:|---:|
| Encoded JS body | 352,029 B | 225,248 B | 36.0% |
| Decoded JS body | 1,194,334 B | 771,814 B | 35.4% |
| Transfer including headers | 354,729 B | 227,948 B | 35.7% |
| JS requests | 9 | 9 | — |

To reproduce from a demo production build (both public Supabase variables blank):

```sh
npm run build
npx playwright install chromium
npm run measure:bundle
npm run test:e2e
```

Opening a lazily loaded screen for the first time transfers additional
JavaScript; the figures above are for the initial dashboard only. Actual
network speed, device performance and hosted compression may differ.
