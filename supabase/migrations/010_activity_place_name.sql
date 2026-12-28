-- Optional venue name. Existing place strings may be either names, addresses
-- or map links: preserve them and do not guess/backfill a venue from them.
-- Supabase CLI runs statements and records the migration in one implicit transaction.
-- Fail safely if active traffic holds a conflicting lock; retry in a quiet window.
set local lock_timeout = '5s';
do $$ begin lock table public.trips in share row exclusive mode; end $$;
alter table vivu.activities add column place_name text
  check (place_name is null or char_length(btrim(place_name)) between 1 and 120);

-- If a valid explicit venue name was already present in a legacy JSON
-- document (e.g. via an API client), project only that value.
update vivu.activities a
set place_name=nullif(btrim(e->>'placeName'),'')
from public.trips t
cross join lateral jsonb_array_elements(t.doc->'events') e
where a.trip_id=t.id and a.activity_key=e->>'id'
  and jsonb_typeof(e->'placeName')='string'
  and char_length(btrim(e->>'placeName')) between 1 and 120;

create or replace function vivu.sync_trip(p_id uuid,p_doc jsonb,p_invite uuid,p_expires timestamptz)
returns void language plpgsql security definer set search_path='' as $$
begin
  if (p_doc->>'id')::uuid is distinct from p_id
    or jsonb_typeof(p_doc->'members') is distinct from 'array'
    or jsonb_typeof(p_doc->'events') is distinct from 'array'
    or jsonb_typeof(p_doc->'expenses') is distinct from 'array'
    or jsonb_typeof(p_doc->'payments') is distinct from 'array'
  then raise exception 'Invalid legacy document for trip %',p_id; end if;

  insert into vivu.trips(id,owner_key,name,destination,start_date,end_date,budget_vnd,cover_url,version)
  values (p_id,p_doc->>'owner',p_doc->>'name',coalesce(p_doc->>'place',''),
    (p_doc->>'start')::date,(p_doc->>'end')::date,(p_doc->>'budget')::bigint,
    nullif(p_doc->>'cover',''),(p_doc->>'version')::int)
  on conflict(id) do update set owner_key=excluded.owner_key,name=excluded.name,destination=excluded.destination,
    start_date=excluded.start_date,end_date=excluded.end_date,budget_vnd=excluded.budget_vnd,
    cover_url=excluded.cover_url,version=excluded.version;

  -- Preserve the trip row (and favorites), while rebuilding its projection.
  delete from vivu.expenses where trip_id=p_id;
  delete from vivu.activities where trip_id=p_id;
  delete from vivu.settlements where trip_id=p_id;
  delete from vivu.trip_members where trip_id=p_id;

  insert into vivu.profiles(user_id,display_name)
  select u.id,m->>'name' from jsonb_array_elements(p_doc->'members') m
    join auth.users u on u.id::text=m->>'id'
  on conflict(user_id) do nothing;

  insert into vivu.trip_members(trip_id,member_key,profile_id,display_name,is_removed,source_order)
  select p_id,m->>'id',u.id,m->>'name',coalesce((m->>'removed')::boolean,false),n::int
    from jsonb_array_elements(p_doc->'members') with ordinality a(m,n)
    left join auth.users u on u.id::text=m->>'id';

  insert into vivu.activities(trip_id,activity_key,name,activity_date,activity_time,place,note,source_order,place_name)
  select p_id,e->>'id',e->>'name',(e->>'date')::date,nullif(e->>'time','')::time,
    coalesce(e->>'place',''),coalesce(e->>'note',''),n::int,
    case when jsonb_typeof(e->'placeName')='string'
      and char_length(btrim(e->>'placeName'))<=120
      then nullif(btrim(e->>'placeName'),'') end
    from jsonb_array_elements(p_doc->'events') with ordinality a(e,n);

  insert into vivu.expenses(trip_id,expense_key,name,expense_date,amount_vnd,category_code,category_raw,payer_key,author_key,source_order)
  select p_id,e->>'id',e->>'name',(e->>'date')::date,(e->>'amount')::bigint,
    coalesce(c.code,'other'),e->>'category',e->>'payer',e->>'author',n::int
    from jsonb_array_elements(p_doc->'expenses') with ordinality a(e,n)
    left join vivu.expense_categories c on c.label=e->>'category';

  insert into vivu.expense_shares(trip_id,expense_key,member_key,share_order,amount_vnd)
  select p_id,e->>'id',m.member_key,m.share_order::int,
    (e->>'amount')::bigint/jsonb_array_length(e->'people')
      + case when m.share_order<= (e->>'amount')::bigint % jsonb_array_length(e->'people') then 1 else 0 end
    from jsonb_array_elements(p_doc->'expenses') e
    cross join lateral jsonb_array_elements_text(e->'people') with ordinality m(member_key,share_order);

  insert into vivu.settlements(trip_id,source_order,from_key,to_key,amount_vnd)
  select p_id,n::int,p->>'from',p->>'to',(p->>'amount')::bigint
    from jsonb_array_elements(p_doc->'payments') with ordinality a(p,n);

  update vivu.trip_invites set revoked_at=now()
    where trip_id=p_id and revoked_at is null and token is distinct from p_invite;
  if p_invite is not null then
    insert into vivu.trip_invites(token,trip_id,created_by_key,expires_at)
      values(p_invite,p_id,p_doc->>'owner',p_expires)
      on conflict(token) do update set expires_at=excluded.expires_at
      where vivu.trip_invites.trip_id=excluded.trip_id and vivu.trip_invites.revoked_at is null;
    if not found then raise exception 'Unexpected reuse of invite %',p_invite; end if;
  end if;
  perform vivu.assert_trip_rules(p_id);
  -- Validate even before transaction commit to name the exact offending expense.
  perform vivu.assert_expense_total(p_id,expense_key)
    from vivu.expenses where trip_id=p_id;
end $$;

-- CREATE OR REPLACE preserves the existing definer privileges and function
-- ACL; do not expose the internal projection RPC.
