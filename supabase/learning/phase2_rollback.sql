-- Optional rollback of phase 2 only, by a DB administrator.
-- Requires explicit operator decision; never run automatically.
-- public.trips and the corrected 002 public.travel remain the source of truth.
-- Export any shadow-only profiles/favorites/invitation history first if needed.
begin;
lock table public.trips in share row exclusive mode;
drop trigger if exists vivu_sync_legacy on public.trips;
drop schema if exists vivu cascade;
commit;
