-- Publish only a minimal revision signal, not itinerary/expense/member data.
-- Realtime DELETE events are not RLS-filtered. A random, unrelated signal ID
-- is the primary key, so a DELETE does not expose the trip's UUID or content.
begin;
create table vivu.trip_sync (
  signal_id uuid primary key default gen_random_uuid(),
  trip_id uuid not null unique references vivu.trips(id) on delete cascade,
  version integer not null check(version>=0)
);
revoke all on vivu.trip_sync from public,anon,authenticated;
grant select on vivu.trip_sync to authenticated;
alter table vivu.trip_sync enable row level security;
create policy trip_sync_member_read on vivu.trip_sync for select to authenticated
  using(vivu.is_active_member(trip_id));

insert into vivu.trip_sync(trip_id,version)
  select id,version from vivu.trips;

create function vivu.sync_trip_revision() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into vivu.trip_sync(trip_id,version) values(new.id,new.version)
  on conflict(trip_id) do update set version=excluded.version
    where vivu.trip_sync.version is distinct from excluded.version;
  return new;
end $$;
revoke execute on function vivu.sync_trip_revision() from public,anon,authenticated;
create trigger trip_revision_signal after insert or update of version on vivu.trips
  for each row execute function vivu.sync_trip_revision();

-- No changes to the publication's global settings or unrelated tables.
-- The hosted Realtime service normally creates supabase_realtime.
do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime') then
    if not exists(select from pg_publication_tables where pubname='supabase_realtime'
                  and schemaname='vivu' and tablename='trip_sync') then
      alter publication supabase_realtime add table vivu.trip_sync;
    end if;
  else
    raise notice 'supabase_realtime publication absent: enable vivu.trip_sync on a hosted project; polling remains available.';
  end if;
end $$;
commit;
