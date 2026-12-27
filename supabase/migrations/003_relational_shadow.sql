-- Phase 2: a normalized, read-only projection of the existing JSONB API.
-- Keep public.trips and public.travel signature; requires migration 002. Run on a staging copy first.
begin;
lock table public.trips in share row exclusive mode;
create schema vivu;
revoke all on schema vivu from public, anon, authenticated;
grant usage on schema vivu to authenticated;

create table vivu.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (btrim(display_name) <> ''),
  avatar_url text
);

create table vivu.trips (
  id uuid primary key references public.trips(id) on delete cascade,
  owner_key text not null check (btrim(owner_key) <> ''),
  name text not null check (btrim(name) <> ''),
  destination text not null default '',
  start_date date not null,
  end_date date not null,
  budget_vnd bigint check (budget_vnd between 0 and 9007199254740991),
  cover_url text,
  time_zone text not null default 'Asia/Ho_Chi_Minh' check (time_zone = 'Asia/Ho_Chi_Minh'),
  currency text not null default 'VND' check (currency = 'VND'),
  version integer not null default 0 check (version >= 0),
  check (end_date between start_date and start_date + 365)
);

-- Preserve original member IDs, including non-UUID historical IDs.
-- A profile exists only when the ID actually matches an auth.users record.
create table vivu.trip_members (
  trip_id uuid references vivu.trips(id) on delete cascade,
  member_key text not null check (btrim(member_key) <> ''),
  profile_id uuid references vivu.profiles(user_id) on delete set null,
  display_name text not null check (btrim(display_name) <> ''),
  is_removed boolean not null default false,
  joined_at timestamptz,
  left_at timestamptz,
  source_order integer not null check (source_order > 0),
  primary key (trip_id, member_key),
  unique (trip_id, source_order),
  unique (trip_id, profile_id),
  check (profile_id is null or profile_id::text = member_key),
  check (left_at is null or is_removed),
  check (joined_at is null or left_at is null or left_at >= joined_at)
);
-- The owner is defined exactly once: this FK, not a duplicate role column.
alter table vivu.trips add constraint trip_owner_is_member
  foreign key (id, owner_key) references vivu.trip_members(trip_id, member_key)
  deferrable initially deferred;

create table vivu.activities (
  trip_id uuid references vivu.trips(id) on delete cascade,
  activity_key text check (btrim(activity_key) <> ''),
  name text not null check (btrim(name) <> ''),
  activity_date date not null,
  activity_time time,
  place text not null default '',
  note text not null default '',
  source_order integer not null check (source_order > 0),
  primary key (trip_id, activity_key),
  unique (trip_id, source_order)
);

create table vivu.expense_categories (
  code text primary key,
  label text not null unique
);
insert into vivu.expense_categories(code,label) values
 ('food','Ăn uống'), ('transport','Di chuyển'), ('lodging','Lưu trú'),
 ('entertainment','Vui chơi'), ('other','Khác');

create table vivu.expenses (
  trip_id uuid references vivu.trips(id) on delete cascade,
  expense_key text check (btrim(expense_key) <> ''),
  name text not null check (btrim(name) <> ''),
  expense_date date not null,
  amount_vnd bigint not null check (amount_vnd between 1 and 9007199254740991),
  category_code text not null references vivu.expense_categories(code),
  category_raw text,
  payer_key text not null,
  author_key text not null,
  source_order integer not null check (source_order > 0),
  primary key (trip_id, expense_key),
  unique (trip_id, source_order),
  foreign key (trip_id,payer_key) references vivu.trip_members(trip_id,member_key),
  foreign key (trip_id,author_key) references vivu.trip_members(trip_id,member_key)
);

create table vivu.expense_shares (
  trip_id uuid,
  expense_key text,
  member_key text,
  share_order integer not null check (share_order > 0),
  -- A share can be zero: 1 VND split between 2 people yields 1 and 0.
  amount_vnd bigint not null check (amount_vnd between 0 and 9007199254740991),
  primary key (trip_id,expense_key,member_key),
  unique (trip_id,expense_key,share_order),
  foreign key (trip_id,expense_key) references vivu.expenses(trip_id,expense_key) on delete cascade,
  foreign key (trip_id,member_key) references vivu.trip_members(trip_id,member_key)
);

create table vivu.settlements (
  trip_id uuid references vivu.trips(id) on delete cascade,
  -- Phase 2 preserves each legacy array occurrence, even identical payments.
  source_order integer not null check (source_order > 0),
  from_key text not null,
  to_key text not null,
  amount_vnd bigint not null check (amount_vnd between 1 and 9007199254740991),
  recorded_at timestamptz,
  primary key (trip_id,source_order),
  foreign key (trip_id,from_key) references vivu.trip_members(trip_id,member_key),
  foreign key (trip_id,to_key) references vivu.trip_members(trip_id,member_key),
  check (from_key <> to_key)
);

create table vivu.trip_invites (
  token uuid primary key,
  trip_id uuid not null references vivu.trips(id) on delete cascade,
  created_by_key text not null,
  created_at timestamptz,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  foreign key (trip_id,created_by_key) references vivu.trip_members(trip_id,member_key)
    deferrable initially deferred,
  check (created_at is null or expires_at > created_at)
);
create unique index trip_invites_one_current on vivu.trip_invites(trip_id) where revoked_at is null;

create table vivu.favorite_trips (
  user_id uuid references vivu.profiles(user_id) on delete cascade,
  trip_id uuid references vivu.trips(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id,trip_id)
);

create index trip_members_active_account on vivu.trip_members(member_key, trip_id) where not is_removed;
create index activities_trip_date on vivu.activities(trip_id, activity_date, activity_time, source_order);
create index expenses_trip_date on vivu.expenses(trip_id, expense_date desc);
create index expenses_trip_category on vivu.expenses(trip_id, category_code);
create index shares_member on vivu.expense_shares(trip_id, member_key);
create index settlements_from on vivu.settlements(trip_id, from_key);
create index settlements_to on vivu.settlements(trip_id, to_key);

-- Deferred checks see the final transaction state, not a partially inserted split.
create function vivu.assert_expense_total(p_trip uuid,p_expense text) returns void
language plpgsql security definer set search_path='' as $$
declare expected bigint; actual numeric; participants bigint;
begin
  select amount_vnd into expected from vivu.expenses where trip_id=p_trip and expense_key=p_expense;
  if not found then return; end if;
  select coalesce(sum(amount_vnd),0),count(*) into actual,participants
    from vivu.expense_shares where trip_id=p_trip and expense_key=p_expense;
  if participants=0 or actual<>expected then
    raise exception 'Expense % in trip %: shares must sum to amount (% vs %)',p_expense,p_trip,actual,expected
      using errcode='23514';
  end if;
end $$;

create function vivu.check_expense_total() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op<>'DELETE' then perform vivu.assert_expense_total(new.trip_id,new.expense_key); end if;
  if tg_op<>'INSERT' then perform vivu.assert_expense_total(old.trip_id,old.expense_key); end if;
  return null;
end $$;
create constraint trigger expense_total_from_expense
  after insert or update on vivu.expenses deferrable initially deferred
  for each row execute function vivu.check_expense_total();
create constraint trigger expense_total_from_shares
  after insert or update or delete on vivu.expense_shares deferrable initially deferred
  for each row execute function vivu.check_expense_total();

create function vivu.assert_trip_rules(p_trip uuid) returns void
language plpgsql security definer set search_path='' as $$
declare t vivu.trips;
begin
  select * into t from vivu.trips where id=p_trip;
  if not found then return; end if;
  if not exists(select from vivu.trip_members where trip_id=p_trip and member_key=t.owner_key and not is_removed) then
    raise exception 'Trip % must have an active owner',p_trip using errcode='23514';
  end if;
  if exists(select from vivu.activities where trip_id=p_trip and activity_date not between t.start_date and t.end_date) then
    raise exception 'Trip % contains activities outside its dates',p_trip using errcode='23514';
  end if;
end $$;

create function vivu.check_trip_rules() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='trips' then
    if tg_op<>'DELETE' then perform vivu.assert_trip_rules(new.id); end if;
  else
    if tg_op<>'DELETE' then perform vivu.assert_trip_rules(new.trip_id); end if;
    if tg_op<>'INSERT' then perform vivu.assert_trip_rules(old.trip_id); end if;
  end if;
  return null;
end $$;
create constraint trigger trip_rules_from_trip after insert or update on vivu.trips
  deferrable initially deferred for each row execute function vivu.check_trip_rules();
create constraint trigger trip_rules_from_members after insert or update or delete on vivu.trip_members
  deferrable initially deferred for each row execute function vivu.check_trip_rules();
create constraint trigger trip_rules_from_activities after insert or update or delete on vivu.activities
  deferrable initially deferred for each row execute function vivu.check_trip_rules();

-- The RPC is still the only writer. A trigger projects each committed version,
-- locking the same legacy row (the original travel RPC already locks it).
create function vivu.sync_trip(p_id uuid,p_doc jsonb,p_invite uuid,p_expires timestamptz)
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

  insert into vivu.activities(trip_id,activity_key,name,activity_date,activity_time,place,note,source_order)
  select p_id,e->>'id',e->>'name',(e->>'date')::date,nullif(e->>'time','')::time,
    coalesce(e->>'place',''),coalesce(e->>'note',''),n::int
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

create function vivu.sync_legacy_trip() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform vivu.sync_trip(new.id,new.doc,new.invite,new.expires);
  return new;
end $$;

-- RLS only allows access to active members. The helper runs as its owner to
-- avoid recursive membership policies, with a fixed search_path.
create function vivu.is_active_member(p_trip uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from vivu.trip_members m
    where m.trip_id=p_trip and m.member_key=auth.uid()::text and not m.is_removed)
$$;
create function vivu.is_owner(p_trip uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from vivu.trips t where t.id=p_trip
    and t.owner_key=auth.uid()::text and vivu.is_active_member(p_trip))
$$;

revoke all on all tables in schema vivu from public, anon, authenticated;
revoke execute on all functions in schema vivu from public, anon, authenticated;
grant execute on function vivu.is_active_member(uuid), vivu.is_owner(uuid) to authenticated;
grant select on all tables in schema vivu to authenticated;
alter table vivu.profiles enable row level security;
alter table vivu.trips enable row level security;
alter table vivu.trip_members enable row level security;
alter table vivu.activities enable row level security;
alter table vivu.expense_categories enable row level security;
alter table vivu.expenses enable row level security;
alter table vivu.expense_shares enable row level security;
alter table vivu.settlements enable row level security;
alter table vivu.trip_invites enable row level security;
alter table vivu.favorite_trips enable row level security;

create policy own_profile on vivu.profiles for select to authenticated using(user_id=auth.uid());
create policy trip_read on vivu.trips for select to authenticated using(vivu.is_active_member(id));
create policy members_read on vivu.trip_members for select to authenticated using(vivu.is_active_member(trip_id));
create policy activities_read on vivu.activities for select to authenticated using(vivu.is_active_member(trip_id));
create policy categories_read on vivu.expense_categories for select to authenticated using(true);
create policy expenses_read on vivu.expenses for select to authenticated using(vivu.is_active_member(trip_id));
create policy shares_read on vivu.expense_shares for select to authenticated using(vivu.is_active_member(trip_id));
create policy settlements_read on vivu.settlements for select to authenticated using(vivu.is_active_member(trip_id));
create policy invites_owner_read on vivu.trip_invites for select to authenticated using(vivu.is_owner(trip_id));
create policy favorites_read on vivu.favorite_trips for select to authenticated
  using(user_id=auth.uid() and vivu.is_active_member(trip_id));
-- Intentionally no authenticated INSERT/UPDATE/DELETE policies or grants.
-- Future repository/API phases must introduce controlled transactional writes.
-- Fail the entire migration if a historical document cannot be represented.
-- public.trips is left intact; repair invalid documents explicitly on staging.
do $$
declare t record;
begin
  for t in select id,doc,invite,expires from public.trips loop
    begin
      perform vivu.sync_trip(t.id,t.doc,t.invite,t.expires);
    exception when others then
      raise exception 'Phase 2 backfill failed for trip %: %',t.id,sqlerrm;
    end;
  end loop;
end $$;

create trigger vivu_sync_legacy after insert or update of doc,invite,expires on public.trips
  for each row execute function vivu.sync_legacy_trip();

commit;
