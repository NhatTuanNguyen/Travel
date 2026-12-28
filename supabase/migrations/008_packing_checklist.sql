-- Personal packing checklist synced across devices; never shared with trip
-- owners or other members. Independent of the trip document version.
begin;
create table vivu.packing_items (
  trip_id uuid not null references vivu.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  label text not null check(label=btrim(label) and char_length(label) between 1 and 120),
  category text not null check(category in ('essential','clothing','toiletries','electronics','activity','other')),
  done boolean not null default false,
  created_at timestamptz not null default now(),
  primary key(trip_id,user_id,id)
);
create unique index packing_unique_label on vivu.packing_items(trip_id,user_id,category,lower(label));
create index packing_display_order on vivu.packing_items(trip_id,user_id,created_at,id);
alter table vivu.packing_items enable row level security;
revoke all on vivu.packing_items from public,anon,authenticated;
grant select on vivu.packing_items to authenticated;
create policy packing_private_read on vivu.packing_items for select to authenticated
using(user_id=auth.uid() and vivu.is_active_member(trip_id));

create function public.packing(p_op text,p_trip uuid,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  item jsonb;
  item_id uuid;
  current_count integer;
begin
  if actor is null or not vivu.is_active_member(p_trip) then
    raise exception 'Bạn không có quyền truy cập checklist' using errcode='42501';
  end if;
  if p_op is null or p_op not in ('list','add','toggle','remove','reset') then raise exception 'Thao tác không hợp lệ' using errcode='22023'; end if;
  if p_op<>'list' then
    -- Serialize packing writes with membership changes, deletion and each
    -- other. Packing does not increment the trip's document revision.
    perform 1 from public.trips where id=p_trip for update;
    if not found or not vivu.is_active_member(p_trip) then
      raise exception 'Bạn không có quyền truy cập checklist' using errcode='42501';
    end if;
    if jsonb_typeof(p_payload) is distinct from 'object' then
      raise exception 'Dữ liệu không hợp lệ' using errcode='22023';
    end if;
    if p_op='add' then
      if jsonb_typeof(p_payload->'items') is distinct from 'array' or jsonb_array_length(p_payload->'items') not between 1 and 20 then
        raise exception 'Mỗi thao tác thêm từ 1 đến 20 mục' using errcode='22023';
      end if;
      select count(*) into current_count from vivu.packing_items where trip_id=p_trip and user_id=actor;
      for item in select value from jsonb_array_elements(p_payload->'items') loop
        if current_count>=200 then raise exception 'Checklist tối đa 200 mục' using errcode='22023'; end if;
        if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'label') is distinct from 'string'
          or jsonb_typeof(item->'category') is distinct from 'string' then raise exception 'Dữ liệu không hợp lệ' using errcode='22023'; end if;
        item_id:=(item->>'id')::uuid;
        insert into vivu.packing_items(trip_id,user_id,id,label,category)
          values(p_trip,actor,item_id,btrim(item->>'label'),item->>'category')
          on conflict do nothing;
        if found then current_count:=current_count+1; end if;
      end loop;
    elsif p_op='toggle' then
      if jsonb_typeof(p_payload->'done') is distinct from 'boolean' then raise exception 'Trạng thái không hợp lệ' using errcode='22023'; end if;
      update vivu.packing_items set done=(p_payload->>'done')::boolean
        where trip_id=p_trip and user_id=actor and id=(p_payload->>'id')::uuid;
      if not found then raise exception 'Không tìm thấy mục' using errcode='P0002'; end if;
    elsif p_op='remove' then
      delete from vivu.packing_items where trip_id=p_trip and user_id=actor and id=(p_payload->>'id')::uuid;
    elsif p_op='reset' then
      update vivu.packing_items set done=false where trip_id=p_trip and user_id=actor and done;
    else raise exception 'Thao tác không hợp lệ' using errcode='22023';
    end if;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'category',category,'done',done) order by created_at,id)
    from vivu.packing_items where trip_id=p_trip and user_id=actor),'[]'::jsonb);
end $$;
revoke execute on function public.packing(text,uuid,jsonb) from public,anon;
grant execute on function public.packing(text,uuid,jsonb) to authenticated;
commit;
