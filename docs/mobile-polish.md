# ViVu — Mobile UX, installable web app metadata, quick search

- Add ViVu's own original app icon (180/192/512 px), manifest, standalone start URL and Apple Web App metadata. Mobile safe-area insets protect top/bottom controls and camera view; page zoom is not disabled. From Settings users can see install instructions or a browser-provided install option when available.
- iPhone Safari: Share → Add to Home Screen → Open as Web App if offered. Android Chrome: menu → Install app/Add to Home Screen. The exact native option depends on browser/OS. See [Apple guidance](https://support.apple.com/guide/iphone/iphea86e5236/ios) and [web app installability](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).
- No service worker or caching of authenticated pages. Installed ViVu still uses the network for shared trip data; TXT itinerary download is the offline fallback. Camera still requires a secure context.
- Dashboard trip search accepts Vietnamese accents or unaccented text, e.g. `da lat`, and multiple terms. Expense history adds search by name/date/person and category filter. Filtering history does **not** change total expenses/balances.
- Map preview opens by default for each itinerary day and Today; native lazy loading defers offscreen third-party iframes. **Ẩn bản đồ** collapses the current preview, and direct navigation links remain available.
- If trip dates change, previously selected day outside the new date range is no longer shown.

## Verification
35 unit tests; Next manifest/icons and viewport metadata checked via browser; actual two-account browser workflow tests accentless search, expense filters/unchanged totals, lazy map, settings install guide, plus itinerary/checklist/expense/export functions. Pose camera and album browser regression runs with the mobile viewport; physical iPhone/Android installation still needs testing.

No database migration and no CI/CD changes in this PR.
