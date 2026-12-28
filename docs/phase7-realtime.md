# ViVu — Phase 7 Realtime Collaboration

Deploy migration `006_realtime.sql` on staging after 001–005. Review the hosted publication in Supabase before releasing. It creates only a small revision-signal table, preserves existing data and existing publication settings.

## Architecture

```
Member A -> REST -> public.travel (locked, versioned write)
                        |
                  vivu relational projection
                        |
                  vivu.trip_sync revision signal
                        |
            Supabase Realtime (UPDATE + RLS)
                        |
Member B -> coalesced REST refetch -> current authoritative data
```

- The source transaction updates the normalized projection and a one-row-per-trip signal. The signal carries only an unrelated random primary key, trip UUID and numeric version. No itinerary/expense/member content is published. Because Supabase Postgres Changes DELETE cannot check RLS, the signal's primary key deliberately does not contain or reveal the trip UUID; the app never subscribes to DELETE.
- `vivu.trip_sync` uses SELECT-only grants and active-member RLS. No need to expose the custom schema as a REST API. The migration adds only this table to the existing `supabase_realtime` publication when present, leaving its global settings and other tables unchanged.
- The client subscribes to UPDATE for the open trip, coalesces bursts, and always re-fetches through the authenticated REST API rather than trusting a change payload. On reconnect/focus it re-fetches. Visible pages also poll every 30 seconds so membership loss, trip deletion and missed signals are detected even without access to a final event. Hidden tabs refresh when visible.
- Refreshes pause during mutations; any fetch initiated before a mutation cannot overwrite a confirmed save. Open edit forms retain their original version, display a stale warning and reject a stale save instead of silently overwriting teammates' changes.
- Subscriptions and poll timers are removed on trip navigation or unmount. Missing membership/deleted trip removes the local list entry and stops its subscription. Temporary network errors show stale state without pretending the data is live.
- Dashboard uses periodic refresh rather than subscribing to every trip; this development-scale approach avoids subscription fan-out. A future scalable implementation can use private broadcast or a finer-grained server query.

Supabase reference: [Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes).

## Verification

- Unit tests for refresh coalescing, local-mutation races, queued updates, disposal and network error recovery.
- PGlite test checks the 006 migration, backfill, publication membership, opaque primary key, version following actual RPC mutations, membership RLS and cascading deletion.
- Hosted integration still needs validation. In the Supabase dashboard check Replication/published tables: `vivu.trip_sync` should belong to `supabase_realtime`. Do not add source trip/expense/member tables to the publication. Run with two test accounts.

### Staging two-browser checklist

1. Lan opens a shared trip in browser 1, Minh opens it in browser 2; both see “Đồng bộ trực tiếp” once subscribed.
2. Lan changes an activity's time. Minh should see the new time without refreshing. Repeat for expenses/settlements and member changes.
3. Open the same activity edit form in both browsers. Save Lan's first. Minh should see a stale indication and a conflict rather than silently overwriting. Close/reopen to edit the latest version.
4. Turn off the network in Minh's browser, edit in Lan's browser, reconnect Minh. Verify the page catches up and no unsynchronized local write succeeds.
5. Remove Minh through Lan's account. Minh must no longer receive new authorized data and should lose access on the next 30-second poll/focus. Check that Postgres changes do not deliver expense or activity contents.
6. Delete an expendable test trip; the other browser must remove it on poll/focus. Check demo mode still operates locally.

This is not a claim that a real hosted Realtime websocket has already been validated.
