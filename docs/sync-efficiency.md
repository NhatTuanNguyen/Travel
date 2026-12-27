# ViVu — Giảm dữ liệu đồng bộ trên mobile

No migration. Build on the authenticated REST API and minimal Realtime revision signal.

- The first trip page load and dashboard still fetch the authoritative trip list. Subsequent visible current-trip polling, change events and mutation completion retrieve only that trip, not every trip's complete history.
- A current trip GET sends `If-None-Match: "version"` when this tab has a verified snapshot. The server **first checks the bearer and active membership** and only then can return 304 with no JSON body. Removed/deleted trips still respond with 404 even if the old ETag matches. Responses are private/no-store; reuse is only in the tab's memory.
- A periodic full list refresh (120s), focus, reconnect and return to a visible tab refresh the sidebar/current account's trip list. Dashboard continues 30-second visible polling; account/invite screens refresh on focus rather than polling unrelated data.
- Snapshot merge updates only the affected trip, keeps the rest, discards stale versions and drops a revoked trip. Current-trip Realtime channel starts only after verified membership and stops if access disappears; cross-account sign-in clears prior business data and reloads.
- Existing mutation-aware refresh coordinator still prevents stale asynchronous reads overwriting a save. The client retains auth verification rather than trading identity checks for speed.

## Verification
Unit tests for full/targeted selection, safe snapshot merges and ETag comparison; actual Next HTTP test confirms authenticated 304/no-store, unauthorized 401 and deleted trip 404 despite matching old ETag. Browser journey checks an actual targeted GET after a save and all previous two-account flows.

A hosted two-account Realtime websocket still requires staging testing. No CI/CD changes.
