-- Owner-created offline members use a reserved, non-account identifier.
-- Linking atomically substitutes the authenticated account in every reference
-- while preserving expense participant order, share amounts, and historic payments.
set local lock_timeout = '5s';
create function public.trip_membership(op text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid text := auth.uid()::text;
  row_data public.trips;
  d jsonb;
  names jsonb;
  n jsonb;
  guest text;
  new_members jsonb := '[]'::jsonb;
  existing jsonb;
begin
  if uid is null then raise exception 'Đăng nhập lại' using errcode='42501'; end if;
  if jsonb_typeof(payload) is distinct from 'object' then
    raise exception 'Dữ liệu không hợp lệ' using errcode='22023';
  end if;
  if op='create' or op='add' then
    names:=payload->'guestNames';
    if jsonb_typeof(names) is distinct from 'array' then
      raise exception 'Danh sách thành viên không hợp lệ' using errcode='22023';
    end if;
    if jsonb_array_length(names) not between 1 and 199 then
      raise exception 'Danh sách thành viên không hợp lệ' using errcode='22023';
    end if;
    for n in select value from jsonb_array_elements(names) loop
      if jsonb_typeof(n) is distinct from 'string' or char_length(btrim(n#>>'{}')) not between 1 and 60
        or btrim(n#>>'{}') ~ '^[[:space:]]*$' or (n#>>'{}') ~ '[[:cntrl:]]' then
        raise exception 'Tên thành viên không hợp lệ' using errcode='22023';
      end if;
      new_members := new_members || jsonb_build_array(jsonb_build_object('id','guest_'||gen_random_uuid()::text,'name',btrim(n#>>'{}')));
    end loop;
    if op='create' then
      -- Existing create RPC remains the authority for owner and metadata.
      perform public.travel('create',payload);
      select * into row_data from public.trips where id=(payload->>'id')::uuid for update;
    else
      select * into row_data from public.trips where id=(payload->>'id')::uuid for update;
      if not found or row_data.doc->>'owner' is distinct from uid then
        raise exception 'Chỉ chủ chuyến được quản lý' using errcode='42501';
      end if;
      if payload->'version' is distinct from row_data.doc->'version' then
        raise exception 'Dữ liệu đã thay đổi' using errcode='40001';
      end if;
    end if;
    d:=row_data.doc;
    if jsonb_array_length(d->'members') + jsonb_array_length(new_members)>200 then
      raise exception 'Tối đa 200 thành viên' using errcode='22023';
    end if;
    d:=d||jsonb_build_object('members',(d->'members')||new_members,'version',(d->>'version')::int + case when op='add' then 1 else 0 end);
    update public.trips set doc=d where id=row_data.id;
    return d;
  end if;
  if op is null or op not in ('preview','join') then raise exception 'Thao tác không hợp lệ' using errcode='22023'; end if;
  -- Valid invitation and source row lock serialize claims and membership changes.
  select * into row_data from public.trips where invite=(payload->>'token')::uuid and expires>now() for update;
  if not found then raise exception 'Link đã hết hạn hoặc bị thu hồi' using errcode='P0002'; end if;
  d:=row_data.doc;
  select m into existing from jsonb_array_elements(d->'members') m where m->>'id'=uid;
  if op='preview' then
    return jsonb_build_object('name',d->>'name','host',d#>>'{members,0,name}',
      'alreadyMember',existing is not null,
      'guests',case when existing is null then coalesce((select jsonb_agg(jsonb_build_object('id',m->>'id','name',m->>'name') order by i)
        from jsonb_array_elements(d->'members') with ordinality x(m,i)
        where m->>'id' ~ '^guest_[0-9a-f-]{36}$' and not coalesce((m->>'removed')::boolean,false)),'[]'::jsonb) else '[]'::jsonb end);
  end if;
  guest:=payload->>'member';
  if guest is null then
    if existing is null and jsonb_array_length(d->'members')>=200 then
      raise exception 'Tối đa 200 thành viên' using errcode='22023';
    end if;
    if existing is not null then
      if coalesce((existing->>'removed')::boolean,false) then
        d:=d||jsonb_build_object('members',(
          select jsonb_agg(case when m->>'id'=uid then m-'removed' else m end order by i)
          from jsonb_array_elements(d->'members') with ordinality a(m,i)
        ),'version',(d->>'version')::int+1);
        update public.trips set doc=d where id=row_data.id;
      end if;
      return to_jsonb(row_data.id);
    end if;
    return public.travel('join',payload);
  end if;
  if existing is not null then
    raise exception 'Tài khoản đã có thành viên trong chuyến đi' using errcode='40001';
  end if;
  if guest !~ '^guest_[0-9a-f-]{36}$' or not exists(
    select from jsonb_array_elements(d->'members') m
    where m->>'id'=guest and not coalesce((m->>'removed')::boolean,false)
  ) then raise exception 'Thành viên không còn có thể liên kết' using errcode='40001'; end if;
  -- The reserved prefix can never match an auth UUID. Do not link a historic
  -- account, removed guest, or existing account to someone else's history.
  d:=d||jsonb_build_object('members',(
    select jsonb_agg(case when m->>'id'=guest then m||jsonb_build_object('id',uid) else m end order by i)
    from jsonb_array_elements(d->'members') with ordinality a(m,i)
  ), 'expenses', coalesce((
    select jsonb_agg(e||jsonb_build_object(
      'payer',case when e->>'payer'=guest then to_jsonb(uid) else e->'payer' end,
      'author',case when e->>'author'=guest then to_jsonb(uid) else e->'author' end,
      'people',(select jsonb_agg(case when p#>>'{}'=guest then to_jsonb(uid) else p end order by j)
        from jsonb_array_elements(e->'people') with ordinality b(p,j))
    ) order by i) from jsonb_array_elements(d->'expenses') with ordinality a(e,i)
  ),'[]'::jsonb), 'payments',coalesce((
    select jsonb_agg(p||jsonb_build_object(
      'from',case when p->>'from'=guest then to_jsonb(uid) else p->'from' end,
      'to',case when p->>'to'=guest then to_jsonb(uid) else p->'to' end
    ) order by i) from jsonb_array_elements(d->'payments') with ordinality a(p,i)
  ),'[]'::jsonb), 'version',(d->>'version')::int+1);
  update public.trips set doc=d where id=row_data.id;
  return to_jsonb(row_data.id);
end $$;
revoke execute on function public.trip_membership(text,jsonb) from public,anon;
grant execute on function public.trip_membership(text,jsonb) to authenticated;

-- Legacy direct join remains supported but cannot bypass the new cap.
-- Historical trips already above the cap are not rewritten or blocked from
-- unrelated edits, linking at the same count, or member removal.
create function vivu.guard_member_limit() returns trigger
language plpgsql set search_path='' as $$
declare previous_count int := 0;
begin
  if jsonb_typeof(new.doc->'members') is distinct from 'array' then return new; end if;
  if tg_op='UPDATE' and jsonb_typeof(old.doc->'members')='array' then
    previous_count:=jsonb_array_length(old.doc->'members');
  end if;
  if jsonb_array_length(new.doc->'members')>greatest(200,previous_count) then
    raise exception 'Tối đa 200 thành viên' using errcode='22023';
  end if;
  return new;
end $$;
revoke execute on function vivu.guard_member_limit() from public,anon,authenticated;
create trigger trip_member_limit before insert or update of doc on public.trips
for each row execute function vivu.guard_member_limit();
