-- Phase 6: enforce financial and membership invariants at the database
-- boundary, including direct legacy RPC calls. Non-destructive upgrade.
begin;

-- Match the deterministic debt allocation in app/model.ts. Use numeric
-- totals to avoid overflow, preserve member source order, and evaluate the
-- OLD committed projection under the same locked legacy trip row.
create function vivu.can_settle(p_trip uuid,p_from text,p_to text,p_amount numeric)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
  keys text[];
  nets numeric[];
  i integer;
  j integer;
  owed numeric;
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
  for i in 1..cardinality(keys) loop
    for j in 1..cardinality(keys) loop
      if nets[i]>=0 or nets[j]<=0 then continue; end if;
      owed:=least(-nets[i],nets[j]);
      if keys[i]=p_from and keys[j]=p_to then return p_amount<=owed; end if;
      nets[i]:=nets[i]+owed;
      nets[j]:=nets[j]-owed;
    end loop;
  end loop;
  return false;
end $$;
revoke execute on function vivu.can_settle(uuid,text,text,numeric) from public,anon,authenticated;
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
   return coalesce((select jsonb_agg(doc order by doc->>'start') from public.trips
     where exists(select from jsonb_array_elements(doc->'members') m where m->>'id'=uid and not coalesce((m->>'removed')::boolean,false))),'[]'::jsonb);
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
commit;
