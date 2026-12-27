-- Defence against permissive policies added by other features in the same
-- Supabase Storage project, and exact JS-safe integer money totals.
begin;

-- Postgres combines permissive policies with OR. Add restrictive, bucket-
-- scoped guards so unrelated broad policies cannot override album privacy.
-- All unrelated buckets are intentionally unaffected. Service role bypasses
-- RLS as usual and should never be used by browser clients.
create policy vivu_album_guard_anon on storage.objects as restrictive
  for all to anon using(bucket_id is distinct from 'vivu-trip-photos')
  with check(bucket_id is distinct from 'vivu-trip-photos');
create policy vivu_album_guard_select on storage.objects as restrictive
  for select to authenticated using(bucket_id is distinct from 'vivu-trip-photos'
    or vivu.is_active_member(vivu.album_trip_id(name)));
create policy vivu_album_guard_insert on storage.objects as restrictive
  for insert to authenticated with check(bucket_id is distinct from 'vivu-trip-photos'
    or vivu.album_can_upload(name));
create policy vivu_album_guard_delete on storage.objects as restrictive
  for delete to authenticated using(bucket_id is distinct from 'vivu-trip-photos' or (
    vivu.is_active_member(vivu.album_trip_id(name)) and
    (split_part(split_part(name,'/',2),'_',1)=auth.uid()::text or vivu.is_owner(vivu.album_trip_id(name)))));
create policy vivu_album_guard_update on storage.objects as restrictive
  for update to authenticated using(bucket_id is distinct from 'vivu-trip-photos')
  with check(bucket_id is distinct from 'vivu-trip-photos');

-- Every amount already has a safe-integer constraint, but summing multiple
-- safe amounts can overflow JavaScript's exact integer range. Validate the
-- legacy source once BEFORE each document write, rather than recalculating
-- the total for every deferred projection row/constraint trigger.
create function vivu.assert_money_exposure(p_doc jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare exposure numeric;
begin
  if jsonb_typeof(p_doc->'expenses') is distinct from 'array'
    or jsonb_typeof(p_doc->'payments') is distinct from 'array'
  then raise exception 'Dữ liệu tài chính không hợp lệ' using errcode='23514'; end if;
  if exists(
    select from jsonb_array_elements((p_doc->'expenses')||(p_doc->'payments')) entry
    where case when jsonb_typeof(entry->'amount')='number'
      then (entry->>'amount')::numeric not between 1 and 9007199254740991
        or trunc((entry->>'amount')::numeric)<>(entry->>'amount')::numeric
      else true end
  ) then raise exception 'Số tiền phải là số nguyên dương an toàn' using errcode='23514'; end if;
  select coalesce(sum((entry->>'amount')::numeric),0) into exposure
    from jsonb_array_elements((p_doc->'expenses')||(p_doc->'payments')) entry;
  if exposure>9007199254740991 then
    raise exception 'Tổng tiền chuyến đi vượt giới hạn số nguyên an toàn' using errcode='23514';
  end if;
end $$;
revoke execute on function vivu.assert_money_exposure(jsonb) from public,anon,authenticated;

create function vivu.guard_trip_money() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform vivu.assert_money_exposure(new.doc);
  return new;
end $$;
revoke execute on function vivu.guard_trip_money() from public,anon,authenticated;
-- Abort atomically on invalid historic totals instead of rewriting money.
do $$ begin perform vivu.assert_money_exposure(doc) from public.trips; end $$;
create trigger trip_money_guard before insert or update of doc on public.trips
  for each row execute function vivu.guard_trip_money();
commit;
