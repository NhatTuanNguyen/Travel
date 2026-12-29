-- Administration is opt-in. No account is seeded and no JWT/user-editable
-- metadata is trusted for privilege. Only a trusted database operator can
-- grant or revoke a role; the application never holds a service-role key.
set local lock_timeout = '5s';

create table vivu.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);
create table vivu.admin_settings (
  singleton boolean primary key default true check (singleton),
  feedback_enabled boolean not null default true,
  demo_trips_enabled boolean not null default true,
  revision integer not null default 0 check (revision >= 0)
);
insert into vivu.admin_settings(singleton) values (true);

-- Review records are internal support workflow, not account suspension or
-- trip ownership. They never grant access to the underlying trip document.
create table vivu.admin_user_reviews (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state text not null check (state in ('normal','follow_up','resolved')),
  note text not null default '' check (char_length(note) <= 500),
  revision integer not null check (revision >= 1),
  updated_at timestamptz not null default now()
);
create table vivu.admin_trip_reviews (
  trip_id uuid primary key references vivu.trips(id) on delete cascade,
  state text not null check (state in ('normal','follow_up','resolved')),
  note text not null default '' check (char_length(note) <= 500),
  revision integer not null check (revision >= 1),
  updated_at timestamptz not null default now()
);
create table vivu.admin_audit (
  id uuid primary key default gen_random_uuid(),
  actor uuid references auth.users(id) on delete set null,
  action text not null check (action in ('review_user','review_trip','settings')),
  target_id uuid,
  created_at timestamptz not null default now()
);
create index admin_audit_recent on vivu.admin_audit(created_at desc,id);

alter table vivu.admin_users enable row level security;
alter table vivu.admin_settings enable row level security;
alter table vivu.admin_user_reviews enable row level security;
alter table vivu.admin_trip_reviews enable row level security;
alter table vivu.admin_audit enable row level security;
revoke all on vivu.admin_users,vivu.admin_settings,vivu.admin_user_reviews,
  vivu.admin_trip_reviews,vivu.admin_audit from public,anon,authenticated;
-- No direct table grants or permissive policies, even for administrators.

create function public.is_vivu_admin() returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists
    (select 1 from vivu.admin_users where user_id=auth.uid())
$$;
revoke all on function public.is_vivu_admin() from public,anon,authenticated;
grant execute on function public.is_vivu_admin() to authenticated;

-- Internal guard for all privileged RPCs, independently of UI/API checks.
create function public.require_vivu_admin() returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_vivu_admin() then
    raise exception 'Bạn không có quyền quản trị.' using errcode='42501';
  end if;
end $$;
revoke all on function public.require_vivu_admin() from public,anon,authenticated;

-- Only allow named, non-sensitive flags to be read; fail closed on missing
-- rows, unknown keys or an unauthenticated actor.
create function public.vivu_feature_enabled(p_key text) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and coalesce((
    select case p_key when 'feedback_enabled' then feedback_enabled
      when 'demo_trips_enabled' then demo_trips_enabled else false end
    from vivu.admin_settings where singleton
  ),false)
$$;
revoke all on function public.vivu_feature_enabled(text) from public,anon,authenticated;
grant execute on function public.vivu_feature_enabled(text) to authenticated;

-- Narrow admin read/write contract. Return only account and trip metadata,
-- counts and review notes, never tokens, password hashes, private itinerary
-- content, receipts, expense amounts, payment details or photos.
create function public.vivu_admin(op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  q text;
  review_state text;
  review_note text;
  page_offset integer;
  page_limit integer;
  expected integer;
  target uuid;
  result jsonb;
begin
  perform public.require_vivu_admin();
  if jsonb_typeof(payload) is distinct from 'object'
    or octet_length(payload::text)>8192 then
    raise exception 'Dữ liệu không hợp lệ.' using errcode='22023';
  end if;

  if op='overview' then
    return jsonb_build_object(
      'users',(select count(*) from auth.users),
      'trips',(select count(*) from vivu.trips),
      'members',(select count(distinct m.profile_id) from vivu.trip_members m
        where not m.is_removed and m.profile_id is not null),
      'tripReviews',(select count(*) from vivu.admin_trip_reviews where state='follow_up'),
      'userReviews',(select count(*) from vivu.admin_user_reviews where state='follow_up'),
      'features',jsonb_build_object(
        'itinerary',(select count(distinct trip_id) from vivu.activities),
        'expenses',(select count(distinct trip_id) from vivu.expenses),
        'settlements',(select count(distinct trip_id) from vivu.settlements),
        'packing',(select count(distinct trip_id) from vivu.packing_items),
        'album',(select count(distinct vivu.album_trip_id(name)) from storage.objects
          where bucket_id='vivu-trip-photos' and vivu.album_trip_id(name) is not null)
      )
    );
  end if;
  if op='settings' then
    return (select jsonb_build_object('feedbackEnabled',feedback_enabled,
      'demoTripsEnabled',demo_trips_enabled,'revision',revision)
      from vivu.admin_settings where singleton);
  end if;

  if op in ('users','trips') then
    if jsonb_typeof(payload->'q') is distinct from 'string'
      or char_length(payload->>'q')>120
      or jsonb_typeof(payload->'state') is distinct from 'string'
      or payload->>'state' not in ('all','normal','follow_up','resolved')
      or jsonb_typeof(payload->'offset') is distinct from 'number'
      or (payload->>'offset') !~ '^[0-9]{1,7}$'
      or jsonb_typeof(payload->'limit') is distinct from 'number'
      or (payload->>'limit') !~ '^[0-9]{1,2}$' then
      raise exception 'Bộ lọc không hợp lệ.' using errcode='22023';
    end if;
    q:=lower(btrim(payload->>'q'));
    review_state:=payload->>'state';
    page_offset:=(payload->>'offset')::integer;
    page_limit:=(payload->>'limit')::integer;
    if page_offset>1000000 or page_limit not between 1 and 50 then
      raise exception 'Trang không hợp lệ.' using errcode='22023';
    end if;
    if op='users' then
      -- auth.users is managed by Supabase. Explicitly pick safe fields, using
      -- JSON projection so disposable auth fixtures with id only still work.
      with candidates as (
        select u.id,
          left(coalesce(to_jsonb(u)->'raw_user_meta_data'->>'display_name',
            to_jsonb(u)->'raw_user_meta_data'->>'full_name',to_jsonb(u)->'raw_user_meta_data'->>'name',
            p.display_name,''),80) as display_name,
          coalesce(to_jsonb(u)->>'email','') as email,
          to_jsonb(u)->>'created_at' as created_at,
          coalesce(r.state,'normal') as state,coalesce(r.note,'') as note,
          coalesce(r.revision,0) as revision,
          exists(select 1 from vivu.admin_users a where a.user_id=u.id) as is_admin
        from auth.users u left join vivu.profiles p on p.user_id=u.id
        left join vivu.admin_user_reviews r on r.user_id=u.id
      ), filtered as (
        select * from candidates c where (review_state='all' or c.state=review_state)
          and (q='' or strpos(lower(c.id::text||' '||c.display_name||' '||c.email),q)>0)
      ), items as (
        select * from filtered order by created_at desc nulls last,id
          offset page_offset limit page_limit
      )
      select jsonb_build_object('total',(select count(*) from filtered),'items',
        coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.display_name,
          'email',i.email,'createdAt',i.created_at,'state',i.state,'note',i.note,
          'revision',i.revision,'isAdmin',i.is_admin,
          'tripCount',(select count(*) from vivu.trip_members m
            where m.profile_id=i.id and not m.is_removed)
        ) order by i.created_at desc nulls last,i.id) from items i),'[]'::jsonb))
        into result;
      return result;
    else
      with filtered as (
        select t.id,t.name,t.destination,t.owner_key,t.start_date,t.end_date,
          coalesce(r.state,'normal') as state,coalesce(r.note,'') as note,
          coalesce(r.revision,0) as revision
        from vivu.trips t left join vivu.admin_trip_reviews r on r.trip_id=t.id
        where (review_state='all' or coalesce(r.state,'normal')=review_state)
          and (q='' or strpos(lower(t.id::text||' '||t.name||' '||t.destination||' '||t.owner_key),q)>0)
      ), items as (
        select * from filtered order by start_date desc,id
          offset page_offset limit page_limit
      )
      select jsonb_build_object('total',(select count(*) from filtered),'items',
        coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,
          'destination',i.destination,'ownerId',i.owner_key,'start',i.start_date,'end',i.end_date,
          'state',i.state,'note',i.note,'revision',i.revision,
          'memberCount',(select count(*) from vivu.trip_members m where m.trip_id=i.id and not m.is_removed),
          'activityCount',(select count(*) from vivu.activities a where a.trip_id=i.id),
          'expenseCount',(select count(*) from vivu.expenses e where e.trip_id=i.id)
        ) order by i.start_date desc,i.id) from items i),'[]'::jsonb))
        into result;
      return result;
    end if;
  end if;

  if op in ('review_user','review_trip','settings_update') then
    if jsonb_typeof(payload->'revision') is distinct from 'number'
      or (payload->>'revision') !~ '^[0-9]{1,9}$' then
      raise exception 'Phiên bản không hợp lệ.' using errcode='22023';
    end if;
    expected:=(payload->>'revision')::integer;
    if op='settings_update' then
      if jsonb_typeof(payload->'feedbackEnabled') is distinct from 'boolean'
        or jsonb_typeof(payload->'demoTripsEnabled') is distinct from 'boolean' then
        raise exception 'Cấu hình không hợp lệ.' using errcode='22023';
      end if;
      update vivu.admin_settings set
        feedback_enabled=(payload->>'feedbackEnabled')::boolean,
        demo_trips_enabled=(payload->>'demoTripsEnabled')::boolean,
        revision=revision+1
        where singleton and revision=expected
        returning jsonb_build_object('feedbackEnabled',feedback_enabled,
          'demoTripsEnabled',demo_trips_enabled,'revision',revision) into result;
      if not found then raise exception 'Cấu hình đã thay đổi.' using errcode='40001'; end if;
      insert into vivu.admin_audit(actor,action) values(auth.uid(),'settings');
      return result;
    end if;
    if jsonb_typeof(payload->'id') is distinct from 'string'
      or (payload->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(payload->'state') is distinct from 'string'
      or payload->>'state' not in ('normal','follow_up','resolved')
      or jsonb_typeof(payload->'note') is distinct from 'string'
      or char_length(payload->>'note')>500 then
      raise exception 'Thông tin rà soát không hợp lệ.' using errcode='22023';
    end if;
    target:=(payload->>'id')::uuid;
    review_state:=payload->>'state'; review_note:=btrim(payload->>'note');
    if op='review_user' then
      -- Lock target for key share so concurrent deletion cannot leave review.
      perform 1 from auth.users where id=target for key share;
      if not found then raise exception 'Không tìm thấy tài khoản.' using errcode='P0002'; end if;
      if expected=0 then
        insert into vivu.admin_user_reviews(user_id,state,note,revision)
          values(target,review_state,review_note,1) on conflict do nothing
          returning jsonb_build_object('id',user_id,'state',state,'note',note,'revision',revision) into result;
      else
        update vivu.admin_user_reviews set state=review_state,note=review_note,
          revision=revision+1,updated_at=now() where user_id=target and revision=expected
          returning jsonb_build_object('id',user_id,'state',state,'note',note,'revision',revision) into result;
      end if;
    else
      perform 1 from vivu.trips where id=target for key share;
      if not found then raise exception 'Không tìm thấy chuyến đi.' using errcode='P0002'; end if;
      if expected=0 then
        insert into vivu.admin_trip_reviews(trip_id,state,note,revision)
          values(target,review_state,review_note,1) on conflict do nothing
          returning jsonb_build_object('id',trip_id,'state',state,'note',note,'revision',revision) into result;
      else
        update vivu.admin_trip_reviews set state=review_state,note=review_note,
          revision=revision+1,updated_at=now() where trip_id=target and revision=expected
          returning jsonb_build_object('id',trip_id,'state',state,'note',note,'revision',revision) into result;
      end if;
    end if;
    if not found then raise exception 'Nội dung rà soát đã thay đổi.' using errcode='40001'; end if;
    insert into vivu.admin_audit(actor,action,target_id) values(auth.uid(),op,target);
    return result;
  end if;

  if op='audit' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',id,'actorId',actor,
      'action',action,'targetId',target_id,'createdAt',created_at) order by created_at desc,id)
      from (select * from vivu.admin_audit order by created_at desc,id limit 20) recent),'[]'::jsonb);
  end if;
  raise exception 'Thao tác quản trị không hợp lệ.' using errcode='22023';
end $$;
revoke all on function public.vivu_admin(text,jsonb) from public,anon,authenticated;
grant execute on function public.vivu_admin(text,jsonb) to authenticated;
