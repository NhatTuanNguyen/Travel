-- Manual VND expense splits, preserving the ordered legacy people array.
-- Existing equal shares already project to vivu.expense_shares. No rows or
-- documents are rewritten. Fail closed if older clients supplied the formerly
-- unknown 'shares' property: do not silently reinterpret historical money.
-- The Supabase CLI records this file in its implicit transaction.
set local lock_timeout = '5s';
do $$ begin lock table public.trips in share row exclusive mode; end $$;
do $$ begin
  if exists (
    select 1 from public.trips t
    cross join lateral jsonb_array_elements(t.doc->'expenses') e
    where e ? 'shares' and jsonb_typeof(e->'shares') is distinct from 'null'
  ) then raise exception 'Historical expenses contain unrecognized shares; investigate before migration 012.' using errcode='22023'; end if;
end $$;

-- Guard the source JSON before projection. All manual entries are validated
-- with numeric arithmetic, including direct authenticated legacy RPC calls.
create function vivu.guard_manual_expense_splits() returns trigger
language plpgsql set search_path='' as $$
declare
  e jsonb;
  part jsonb;
  total numeric;
  amount numeric;
  n numeric;
  old_manual jsonb:='{}'::jsonb;
  prior_split jsonb;
begin
  if tg_op='UPDATE' then
    if new.doc->'expenses' is not distinct from old.doc->'expenses' then return new; end if;
    -- Index only committed manual splits once; avoid O(E²) scans over equal
    -- historical expenses and skip revalidating unchanged manual allocations.
    select coalesce(jsonb_object_agg(p->>'id',jsonb_build_object(
      'amount',p->'amount','people',p->'people','shares',p->'shares')),'{}'::jsonb)
    into old_manual from jsonb_array_elements(old.doc->'expenses') p
    where jsonb_typeof(p->'shares')='array';
  end if;
  for e in select value from jsonb_array_elements(new.doc->'expenses') loop
    -- Older clients may omit an unknown field while editing a title. Never
    -- silently discard a committed manual split; explicit JSON null switches
    -- back to equal splitting. Removed expenses follow existing RPC rules.
    prior_split:=old_manual->(e->>'id');
    if e->'shares' is null and prior_split is not null then
      raise exception 'Không thể bỏ số tiền chia riêng; chọn chia đều hoặc nhập lại.' using errcode='22023';
    end if;
    if e->'shares' is null or jsonb_typeof(e->'shares')='null' then continue; end if;
    if prior_split is not null and prior_split=jsonb_build_object(
      'amount',e->'amount','people',e->'people','shares',e->'shares') then continue; end if;
    if jsonb_typeof(e->'shares') is distinct from 'array'
       or jsonb_typeof(e->'people') is distinct from 'array'
       or jsonb_typeof(e->'amount') is distinct from 'number' then
      raise exception 'Số tiền chia riêng không hợp lệ.' using errcode='22023';
    end if;
    if jsonb_array_length(e->'shares') not between 1 and 200
       or jsonb_array_length(e->'shares')<>jsonb_array_length(e->'people') then
      raise exception 'Số tiền chia riêng không khớp danh sách người chia.' using errcode='22023';
    end if;
    amount:=(e->>'amount')::numeric;
    if amount<1 or amount>9007199254740991 or amount<>trunc(amount) then
      raise exception 'Số tiền khoản chi không hợp lệ.' using errcode='22023';
    end if;
    total:=0;
    for part in select value from jsonb_array_elements(e->'shares') loop
      if jsonb_typeof(part) is distinct from 'number' then
        raise exception 'Số tiền chia riêng không hợp lệ.' using errcode='22023';
      end if;
      n:=(part#>>'{}')::numeric;
      if n<0 or n>9007199254740991 or n<>trunc(n) then
        raise exception 'Số tiền chia riêng phải là số nguyên VND không âm.' using errcode='22023';
      end if;
      total:=total+n;
    end loop;
    if total<>amount then raise exception 'Tổng tiền chia riêng phải bằng số tiền khoản chi.' using errcode='22023'; end if;
  end loop;
  return new;
end $$;
revoke execute on function vivu.guard_manual_expense_splits() from public,anon,authenticated;
create trigger trip_expense_split_guard before insert or update of doc on public.trips
for each row execute function vivu.guard_manual_expense_splits();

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
    case when jsonb_typeof(e->'shares')='array'
      then ((e->'shares')->>(m.share_order::int-1))::numeric::bigint
      else (e->>'amount')::bigint/jsonb_array_length(e->'people')
        + case when m.share_order<= (e->>'amount')::bigint % jsonb_array_length(e->'people') then 1 else 0 end
    end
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


-- Match the browser plan exactly: compare original source-order allocation
-- with exact opposing balances first, then largest residuals (ties use source
-- order). Choose optimized only if it reduces transfers. No claim of globally
-- minimal transfers; all plans settle the complete net balance.
create function vivu.compute_settlement_plan(p_keys text[],p_nets numeric[],p_prioritize boolean)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  nets numeric[]:=p_nets;
  plan jsonb:='[]'::jsonb;
  i integer;
  j integer;
  k integer;
  exact_i integer;
  exact_j integer;
  owed numeric;
begin
  if p_keys is null then return plan; end if;
  loop
    i:=null; j:=null;
    for k in 1..cardinality(p_keys) loop
      if i is null and nets[k]<0 then i:=k; end if;
      if j is null and nets[k]>0 then j:=k; end if;
    end loop;
    if i is null or j is null then exit; end if;
    if p_prioritize then
      -- Let PostgreSQL join opposing numeric balances instead of a nested
      -- PL/pgSQL loop; choose the first matching pair in member source order.
      select deb.idx::int,cred.idx::int into exact_i,exact_j
      from unnest(nets) with ordinality deb(net,idx)
      join unnest(nets) with ordinality cred(net,idx) on cred.net=-deb.net
      where deb.net<0 order by deb.idx,cred.idx limit 1;
      if found then
        i:=exact_i; j:=exact_j;
      else
        for k in 1..cardinality(p_keys) loop
          if nets[k]<nets[i] then i:=k; end if;
          if nets[k]>nets[j] then j:=k; end if;
        end loop;
      end if;
    end if;
    owed:=least(-nets[i],nets[j]);
    plan:=plan || jsonb_build_array(jsonb_build_object('from',p_keys[i],'to',p_keys[j],'amount',owed));
    nets[i]:=nets[i]+owed;
    nets[j]:=nets[j]-owed;
  end loop;
  return plan;
end $$;
revoke execute on function vivu.compute_settlement_plan(text[],numeric[],boolean) from public,anon,authenticated;

create or replace function vivu.can_settle(p_trip uuid,p_from text,p_to text,p_amount numeric)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
  keys text[];
  nets numeric[];
  original jsonb;
  optimized jsonb;
begin
  if p_from is null or p_to is null or p_from=p_to or p_amount is null
     or p_amount<1 or p_amount>9007199254740991 or p_amount<>trunc(p_amount)
  then return false; end if;
  with deltas as (
    select payer_key as member_key,amount_vnd::numeric as amount from vivu.expenses where trip_id=p_trip
    union all select member_key,-amount_vnd::numeric from vivu.expense_shares where trip_id=p_trip
    union all select from_key,amount_vnd::numeric from vivu.settlements where trip_id=p_trip
    union all select to_key,-amount_vnd::numeric from vivu.settlements where trip_id=p_trip
  ), totals as (
    select m.member_key,m.source_order,coalesce(sum(d.amount),0) as net
    from vivu.trip_members m left join deltas d using(member_key)
    where m.trip_id=p_trip group by m.member_key,m.source_order
  )
  select array_agg(member_key order by source_order),array_agg(net order by source_order)
    into keys,nets from totals;
  if keys is null then return false; end if;
  original:=vivu.compute_settlement_plan(keys,nets,false);
  optimized:=vivu.compute_settlement_plan(keys,nets,true);
  -- During migration-first deployment, the previous app still recommends
  -- the original source-order plan. Accept its valid pairs too. Both plans
  -- only transfer between actual debtors/creditors within their outstanding
  -- net balance, so this does not permit overpayment. New REST/UI recommend
  -- the shorter plan exclusively.
  return exists (
    select from jsonb_array_elements(original) p
    where p->>'from'=p_from and p->>'to'=p_to and p_amount<=(p->>'amount')::numeric
  ) or (
    jsonb_array_length(optimized)<jsonb_array_length(original) and exists (
      select from jsonb_array_elements(optimized) p
      where p->>'from'=p_from and p->>'to'=p_to and p_amount<=(p->>'amount')::numeric
    )
  );
end $$;
revoke execute on function vivu.can_settle(uuid,text,text,numeric) from public,anon,authenticated;
