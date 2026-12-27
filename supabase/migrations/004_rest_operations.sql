-- Phase 5: add targeted member-only read, owner-only versioned deletion,
-- and optional exact invite revocation. Keep legacy clients compatible.
begin;
create or replace function public.travel(op text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 uid text := auth.uid()::text;
 row_data public.trips;
 old_doc jsonb;
 d jsonb := payload;
 token uuid;
begin
 if uid is null then raise exception 'Đăng nhập lại'; end if;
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
 if not found or not exists(select from jsonb_array_elements(old_doc->'members') m where m->>'id'=uid and not coalesce((m->>'removed')::boolean,false)) then raise exception 'Bạn không có quyền truy cập'; end if;
 if op='delete' then
   if old_doc->>'owner'<>uid then raise exception 'Chỉ chủ chuyến được quản lý' using errcode='42501'; end if;
   if d->'version' is distinct from old_doc->'version' then raise exception 'Dữ liệu đã thay đổi. Hãy tải lại trang.' using errcode='40001'; end if;
   delete from public.trips where id=row_data.id;
   return to_jsonb(row_data.id);
 end if;
 if op in ('invite','revoke','remove') then
   if old_doc->>'owner'<>uid then raise exception 'Chỉ chủ chuyến được quản lý'; end if;
   if op='invite' then token:=gen_random_uuid(); end if;
   if op='revoke' and payload ? 'token' and row_data.invite is distinct from (payload->>'token')::uuid then
     raise exception 'Link đã hết hạn hoặc bị thu hồi' using errcode='P0002';
   end if;
   if op='remove' and payload->>'member'<>uid then
     update public.trips set doc=doc||jsonb_build_object('version',(doc->>'version')::int+1,'members',
     (select jsonb_agg(case when m->>'id'=payload->>'member' then m||'{"removed":true}'::jsonb else m end order by idx) from jsonb_array_elements(doc->'members') with ordinality arr(m,idx))) where id=row_data.id;
   end if;
   update public.trips set invite=token,expires=now()+interval '7 days' where id=row_data.id;
   return to_jsonb(token);
 end if;
 if op<>'save' or d->'version' is distinct from old_doc->'version' then raise exception 'Dữ liệu đã thay đổi. Hãy tải lại trang.'; end if;
 if d->'members' is distinct from old_doc->'members' or d->'owner' is distinct from old_doc->'owner' then raise exception 'Sai thông tin thành viên'; end if;
 if old_doc->>'owner'<>uid and
 ((d-'events'-'expenses'-'payments') is distinct from (old_doc-'events'-'expenses'-'payments')
 or (select coalesce(jsonb_agg(e),'[]') from jsonb_array_elements(d->'expenses') e where e->>'author' is distinct from uid)
 is distinct from (select coalesce(jsonb_agg(e),'[]') from jsonb_array_elements(old_doc->'expenses') e where e->>'author' is distinct from uid)) then raise exception 'Bạn không được sửa mục này'; end if;
 -- JSONB containment ignores order and duplicate occurrences; require the old
 -- payment array to remain an exact prefix (append-only history).
 if jsonb_typeof(d->'payments') is distinct from 'array'
   or jsonb_array_length(d->'payments') < jsonb_array_length(old_doc->'payments')
   or exists(
     select from jsonb_array_elements(old_doc->'payments') with ordinality a(p,i)
     where (d->'payments'->((i-1)::int)) is distinct from p
   ) then raise exception 'Sai lịch sử thanh toán'; end if;
 update public.trips set doc=d||jsonb_build_object('version',(d->>'version')::int+1) where id=row_data.id;
 return d->'id';
end; $$;
revoke execute on function public.travel(text,jsonb) from public,anon;
grant execute on function public.travel(text,jsonb) to authenticated;
commit;
