-- Prevent authenticated callers of the legacy JSONB RPC from persisting
-- values that PostgreSQL's projection would silently coerce into text but
-- which violate the browser's Trip contract (e.g. a JSON object as a name).
-- Do not rewrite existing documents. Leave unchanged historical fields alone
-- so legitimate edits/removals can repair them incrementally.
-- Supabase CLI runs statements and records the migration in one implicit transaction.
-- Fail safely if active traffic holds a conflicting lock; retry in a quiet window.
set local lock_timeout = '5s';

create function vivu.assert_changed_trip_field(
  p_next jsonb, p_prev jsonb, p_key text, p_kind text,
  p_optional boolean default false, p_max_length integer default 0,
  p_nonblank boolean default false, p_pattern text default null
) returns void
language plpgsql immutable set search_path='' as $$
declare v jsonb := p_next->p_key; s text; n numeric;
begin
  if p_prev is not null and v is not distinct from p_prev->p_key then
    return;
  end if;

  if p_optional and (v is null or jsonb_typeof(v)='null') then
    return;
  end if;

  if jsonb_typeof(v) is distinct from p_kind then
    raise exception 'Dữ liệu chuyến đi không hợp lệ (%).', p_key using errcode='22023';
  end if;

  if p_kind='string' then
    s:=p_next->>p_key;
    if (p_max_length>0 and char_length(s)>p_max_length)
      or (p_nonblank and btrim(s)='')
      or (p_pattern is not null and s !~ p_pattern) then
      raise exception 'Dữ liệu chuyến đi không hợp lệ (%).', p_key using errcode='22023';
    end if;
  elsif p_kind='number' then
    n:=(p_next->>p_key)::numeric;
    if n<0 or n>9007199254740991 or n<>trunc(n) then
      raise exception 'Dữ liệu chuyến đi không hợp lệ (%).', p_key using errcode='22023';
    end if;
  end if;
end $$;
revoke execute on function vivu.assert_changed_trip_field(jsonb,jsonb,text,text,boolean,integer,boolean,text)
  from public,anon,authenticated;

create function vivu.guard_trip_document() returns trigger
language plpgsql set search_path='' as $$
declare
  prev_doc jsonb;
  collection text;
  prev_items jsonb;
  item jsonb;
  prior jsonb;
  person jsonb;
  position bigint;
  date_pattern constant text := '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';
  time_pattern constant text := '^$|^([01][0-9]|2[0-3]):[0-5][0-9]$';
  item_pattern constant text := '^[A-Za-z0-9_-]+$';
begin
  if tg_op='UPDATE' then
    if new.doc is not distinct from old.doc then return new; end if;
    prev_doc:=old.doc;
  end if;
  if jsonb_typeof(new.doc) is distinct from 'object' then
    raise exception 'Dữ liệu chuyến đi không hợp lệ.' using errcode='22023';
  end if;

  perform vivu.assert_changed_trip_field(new.doc,prev_doc,'id','string',false,36,true);
  perform vivu.assert_changed_trip_field(new.doc,prev_doc,'owner','string',false,100,true);
  perform vivu.assert_changed_trip_field(new.doc,prev_doc,'name','string',false,90,true);
  perform vivu.assert_changed_trip_field(new.doc,prev_doc,'place','string',false,120);
  perform vivu.assert_changed_trip_field(new.doc,prev_doc,'start','string',false,10,true,date_pattern);
  perform vivu.assert_changed_trip_field(new.doc,prev_doc,'end','string',false,10,true,date_pattern);
  -- The legacy create RPC emits JSON null for omitted budget and cover.
  perform vivu.assert_changed_trip_field(new.doc,prev_doc,'budget','number',true);
  perform vivu.assert_changed_trip_field(new.doc,prev_doc,'cover','string',true,50);
  perform vivu.assert_changed_trip_field(new.doc,prev_doc,'version','number');

  -- Match existing rows by id rather than repeatedly scanning the original
  -- array. Compare payments by ordinal, preserving append-only history.
  foreach collection in array array['members','events','expenses','payments'] loop
    if jsonb_typeof(new.doc->collection) is distinct from 'array' then
      raise exception 'Dữ liệu chuyến đi không hợp lệ (%).', collection using errcode='22023';
    end if;
    if (new.doc->collection) is not distinct from (prev_doc->collection) then
      continue;
    end if;
    prev_items:=null;
    if collection<>'payments' and jsonb_typeof(prev_doc->collection)='array' then
      select jsonb_object_agg(e->>'id',e) into prev_items
        from jsonb_array_elements(prev_doc->collection) e;
    end if;
    for item, position in
      select e,i from jsonb_array_elements(new.doc->collection) with ordinality a(e,i)
    loop
      if jsonb_typeof(item) is distinct from 'object' then
        raise exception 'Dữ liệu chuyến đi không hợp lệ (%).', collection using errcode='22023';
      end if;
      if collection='payments' then
        prior:=prev_doc->collection->((position-1)::int);
      else
        prior:=prev_items->(item->>'id');
      end if;
      if item is not distinct from prior then continue; end if;

      if collection<>'payments' then
        perform vivu.assert_changed_trip_field(item,prior,'id','string',false,100,true,item_pattern);
        perform vivu.assert_changed_trip_field(item,prior,'name','string',false,
          case when collection='members' then 60 else 90 end,true);
      end if;
      if collection='members' then
        perform vivu.assert_changed_trip_field(item,prior,'removed','boolean',true);
      elsif collection='events' then
        perform vivu.assert_changed_trip_field(item,prior,'date','string',false,10,true,date_pattern);
        perform vivu.assert_changed_trip_field(item,prior,'time','string',true,5,false,time_pattern);
        perform vivu.assert_changed_trip_field(item,prior,'place','string',true,200);
        perform vivu.assert_changed_trip_field(item,prior,'placeName','string',true,120);
        perform vivu.assert_changed_trip_field(item,prior,'note','string',true,2000);
      elsif collection='expenses' then
        perform vivu.assert_changed_trip_field(item,prior,'date','string',false,10,true,date_pattern);
        perform vivu.assert_changed_trip_field(item,prior,'amount','number');
        perform vivu.assert_changed_trip_field(item,prior,'payer','string',false,100,true);
        perform vivu.assert_changed_trip_field(item,prior,'author','string',false,100,true);
        perform vivu.assert_changed_trip_field(item,prior,'category','string',true,80);
        perform vivu.assert_changed_trip_field(item,prior,'people','array');
        if (item->'people') is distinct from (prior->'people') then
          if jsonb_array_length(item->'people') not between 1 and 200 then
            raise exception 'Danh sách người chia không hợp lệ.' using errcode='22023';
          end if;
          for person in select value from jsonb_array_elements(item->'people') loop
            if jsonb_typeof(person) is distinct from 'string'
              or btrim(person#>>'{}')='' or char_length(person#>>'{}')>100 then
              raise exception 'Danh sách người chia không hợp lệ.' using errcode='22023';
            end if;
          end loop;
        end if;
      else
        perform vivu.assert_changed_trip_field(item,prior,'from','string',false,100,true);
        perform vivu.assert_changed_trip_field(item,prior,'to','string',false,100,true);
        perform vivu.assert_changed_trip_field(item,prior,'amount','number');
      end if;
    end loop;
  end loop;
  return new;
end $$;
revoke execute on function vivu.guard_trip_document() from public,anon,authenticated;

create trigger trip_document_guard before insert or update of doc on public.trips
for each row execute function vivu.guard_trip_document();
-- Index-backed list only. Every other operation (including authorization,
-- locking, financial constraints and grants) is identical to migration 005.
create or replace function public.travel(op text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 uid text := auth.uid()::text;
 row_data public.trips;
 old_doc jsonb;
 d jsonb := payload;
 token uuid;
 payment jsonb;
 old_payment_count integer;
begin
 if uid is null then raise exception 'Đăng nhập lại' using errcode='42501'; end if;
 if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Dữ liệu không hợp lệ' using errcode='22023'; end if;
 if op='list' then
   -- Membership is already projected transactionally by vivu.sync_trip.
   -- The partial index trip_members_active_account avoids parsing the
   -- members array of every unrelated trip on each dashboard poll.
   return coalesce((select jsonb_agg(t.doc order by t.doc->>'start')
     from vivu.trip_members m join public.trips t on t.id=m.trip_id
     where m.member_key=uid and not m.is_removed),'[]'::jsonb);
 end if;
 if op='get' then
   select doc into old_doc from public.trips
   where id=(payload->>'id')::uuid
     and exists(select from jsonb_array_elements(doc->'members') m where m->>'id'=uid and not coalesce((m->>'removed')::boolean,false));
   -- Do not distinguish inaccessible trips from missing trips.
   return old_doc;
 end if;
 if op='join' or op='preview' then
   select * into row_data from public.trips where invite=(payload->>'token')::uuid and expires>now() for update;
   if not found then raise exception 'Link đã hết hạn hoặc bị thu hồi'; end if;
   if op='preview' then return jsonb_build_object('name',row_data.doc->>'name','host',row_data.doc#>>'{members,0,name}'); end if;
   if not exists(select from jsonb_array_elements(row_data.doc->'members') m where m->>'id'=uid and not coalesce((m->>'removed')::boolean,false)) then
     update public.trips set doc=doc||jsonb_build_object('version',(doc->>'version')::int+1,'members',
       coalesce((select jsonb_agg(m order by idx) from jsonb_array_elements(doc->'members') with ordinality arr(m,idx) where m->>'id'<>uid),'[]'::jsonb)
       ||jsonb_build_array(jsonb_build_object('id',uid,'name',left(payload->>'name',60)))) where id=row_data.id;
   end if;
   return to_jsonb(row_data.id);
 end if;
 if op='create' then
   insert into public.trips(id,doc) values ((d->>'id')::uuid,jsonb_build_object('id',d->>'id','name',d->>'name','place',d->>'place','start',d->>'start','end',d->>'end','owner',uid,'budget',d->'budget','cover',d->'cover','version',0,'events','[]'::jsonb,'expenses','[]'::jsonb,'payments','[]'::jsonb,'members',jsonb_build_array(jsonb_build_object('id',uid,'name',d#>>'{members,0,name}'))));
   return d->'id';
 end if;
 select * into row_data from public.trips where id=(d->>'id')::uuid for update;
 old_doc:=row_data.doc;
 if not found or not exists(select from jsonb_array_elements(old_doc->'members') m where m->>'id'=uid and not coalesce((m->>'removed')::boolean,false)) then raise exception 'Bạn không có quyền truy cập' using errcode='42501'; end if;
 if op='delete' then
   if old_doc->>'owner'<>uid then raise exception 'Chỉ chủ chuyến được quản lý' using errcode='42501'; end if;
   if d->'version' is distinct from old_doc->'version' then raise exception 'Dữ liệu đã thay đổi. Hãy tải lại trang.' using errcode='40001'; end if;
   delete from public.trips where id=row_data.id;
   return to_jsonb(row_data.id);
 end if;
 if op='leave' then
   if old_doc->>'owner'=uid then raise exception 'Chủ chuyến không thể rời chuyến' using errcode='42501'; end if;
   update public.trips set doc=doc||jsonb_build_object('version',(doc->>'version')::int+1,'members',
     (select jsonb_agg(case when m->>'id'=uid then m||'{"removed":true}'::jsonb else m end order by idx)
       from jsonb_array_elements(doc->'members') with ordinality arr(m,idx))) where id=row_data.id;
   return to_jsonb(row_data.id);
 end if;
 if op in ('invite','revoke','remove') then
   if old_doc->>'owner'<>uid then raise exception 'Chỉ chủ chuyến được quản lý' using errcode='42501'; end if;
   if op='invite' then
     -- Per-trip rotation throttling under the same source row lock. Newly
     -- created tokens carry a real timestamp; historical unknowns remain null.
     if (select count(*) from vivu.trip_invites i
          where i.trip_id=row_data.id and i.created_at>=now()-interval '1 minute')>=5
     then raise exception 'Quá nhiều yêu cầu tạo link mời' using errcode='PT429'; end if;
     token:=gen_random_uuid();
   end if;
   if op='revoke' and payload ? 'token' and row_data.invite is distinct from (payload->>'token')::uuid then
     raise exception 'Link đã hết hạn hoặc bị thu hồi' using errcode='P0002';
   end if;
   if op='remove' then
     if payload->>'member'=uid then raise exception 'Không thể gỡ chủ chuyến' using errcode='22023'; end if;
     if not exists(select from jsonb_array_elements(old_doc->'members') m where m->>'id'=payload->>'member' and not coalesce((m->>'removed')::boolean,false))
       then raise exception 'Không tìm thấy thành viên' using errcode='P0002'; end if;
     update public.trips set doc=doc||jsonb_build_object('version',(doc->>'version')::int+1,'members',
     (select jsonb_agg(case when m->>'id'=payload->>'member' then m||'{"removed":true}'::jsonb else m end order by idx) from jsonb_array_elements(doc->'members') with ordinality arr(m,idx))) where id=row_data.id;
   end if;
   update public.trips set invite=token,expires=now()+interval '7 days' where id=row_data.id;
   if op='invite' then
     update vivu.trip_invites i set created_at=now()
       where i.trip_id=row_data.id and i.revoked_at is null and i.created_at is null;
   end if;
   return to_jsonb(token);
 end if;
 if op<>'save' then raise exception 'Thao tác không hợp lệ' using errcode='22023'; end if;
 if d->'version' is distinct from old_doc->'version' then raise exception 'Dữ liệu đã thay đổi. Hãy tải lại trang.' using errcode='40001'; end if;
 if d->'members' is distinct from old_doc->'members' or d->'owner' is distinct from old_doc->'owner' then raise exception 'Sai thông tin thành viên' using errcode='42501'; end if;
 if old_doc->>'owner'<>uid and
 ((d-'events'-'expenses'-'payments') is distinct from (old_doc-'events'-'expenses'-'payments')
 or (select coalesce(jsonb_agg(e),'[]') from jsonb_array_elements(d->'expenses') e where e->>'author' is distinct from uid)
 is distinct from (select coalesce(jsonb_agg(e),'[]') from jsonb_array_elements(old_doc->'expenses') e where e->>'author' is distinct from uid)) then raise exception 'Bạn không được sửa mục này' using errcode='42501'; end if;
 -- The author is immutable even when an owner edits another member's expense.
 -- A fresh expense must belong to the actor, and removed members cannot be
 -- introduced to new expenses or added to existing participant/payer fields.
 if exists(
   select from jsonb_array_elements(d->'expenses') e
   left join lateral (
      select o as expense from jsonb_array_elements(old_doc->'expenses') o
      where o->>'id'=e->>'id'
   ) previous on true
   where (previous.expense is null and e->>'author' is distinct from uid)
      or (previous.expense is not null and e->>'author' is distinct from previous.expense->>'author')
      or (e->>'payer' is distinct from previous.expense->>'payer' and not exists(
        select from jsonb_array_elements(old_doc->'members') m
        where m->>'id'=e->>'payer' and not coalesce((m->>'removed')::boolean,false)))
      or exists(
        select from jsonb_array_elements_text(e->'people') p(person)
        where not coalesce(previous.expense->'people' ? p.person,false)
          and not exists(select from jsonb_array_elements(old_doc->'members') m
            where m->>'id'=p.person and not coalesce((m->>'removed')::boolean,false))
      )
 ) then raise exception 'Thông tin tác giả hoặc người chia không hợp lệ' using errcode='42501'; end if;
 -- JSONB containment ignores order and duplicate occurrences; require the old
 -- payment array to remain an exact prefix (append-only history).
 if jsonb_typeof(d->'payments') is distinct from 'array'
   or jsonb_array_length(d->'payments') < jsonb_array_length(old_doc->'payments')
   or exists(
     select from jsonb_array_elements(old_doc->'payments') with ordinality a(p,i)
     where (d->'payments'->((i-1)::int)) is distinct from p
   ) then raise exception 'Sai lịch sử thanh toán' using errcode='23514'; end if;
 old_payment_count:=jsonb_array_length(old_doc->'payments');
 if jsonb_array_length(d->'payments')>old_payment_count then
   if jsonb_array_length(d->'payments')<>old_payment_count+1
      or (d-'payments') is distinct from (old_doc-'payments')
   then raise exception 'Chỉ ghi nhận một thanh toán trong mỗi thao tác' using errcode='23514'; end if;
   payment:=d->'payments'->old_payment_count;
   if payment->>'from' is distinct from uid and old_doc->>'owner'<>uid
   then raise exception 'Bạn không được ghi nhận khoản thanh toán này' using errcode='42501'; end if;
   if jsonb_typeof(payment->'amount') is distinct from 'number'
      or not vivu.can_settle(row_data.id,payment->>'from',payment->>'to',(payment->>'amount')::numeric)
   then raise exception 'Khoản thanh toán không hợp lệ hoặc vượt quá công nợ' using errcode='23514'; end if;
 end if;
 update public.trips set doc=d||jsonb_build_object('version',(d->>'version')::int+1) where id=row_data.id;
 return d->'id';
end; $$;
revoke execute on function public.travel(text,jsonb) from public,anon;
grant execute on function public.travel(text,jsonb) to authenticated;
