-- Private photo album. Supabase provides storage.buckets/objects.
-- No existing objects are modified; all file writes/deletes still use Storage API.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('vivu-trip-photos','vivu-trip-photos',false,25*1024*1024,array['image/jpeg','image/png'])
on conflict(id) do nothing;
do $$ begin
  if not exists(select from storage.buckets where id='vivu-trip-photos' and public=false
     and file_size_limit=25*1024*1024 and allowed_mime_types @> array['image/jpeg','image/png']
     and allowed_mime_types <@ array['image/jpeg','image/png'])
  then raise exception 'Existing album bucket does not match ViVu private settings'; end if;
end $$;

-- Object path: <trip UUID>/<uploader UUID>_<photo UUID>.jpg|png
-- Parse safely so arbitrary storage names cannot cause UUID cast errors.
create function vivu.album_trip_id(p_name text) returns uuid
language sql immutable strict set search_path='' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
    then split_part(p_name,'/',1)::uuid else null end
$$;
revoke execute on function vivu.album_trip_id(text) from public,anon;
grant execute on function vivu.album_trip_id(text) to authenticated;

-- Serialize Storage metadata insertion with the source trip's deletion.
-- The actor still needs active membership and their own uploader path.
create function vivu.album_can_upload(p_name text) returns boolean
language plpgsql security definer set search_path='' as $$
declare trip_id uuid:=vivu.album_trip_id(p_name);
begin
  if trip_id is null or auth.uid() is null
    or split_part(split_part(p_name,'/',2),'_',1) is distinct from auth.uid()::text then return false; end if;
  if not vivu.is_active_member(trip_id) then return false; end if;
  perform 1 from public.trips where id=trip_id for key share;
  if not found then return false; end if;
  return vivu.is_active_member(trip_id);
end $$;
revoke execute on function vivu.album_can_upload(text) from public,anon;
grant execute on function vivu.album_can_upload(text) to authenticated;

create policy vivu_album_member_read on storage.objects for select to authenticated
using(bucket_id='vivu-trip-photos' and vivu.is_active_member(vivu.album_trip_id(name)));
create policy vivu_album_member_upload on storage.objects for insert to authenticated
with check(bucket_id='vivu-trip-photos' and vivu.album_can_upload(name));
create policy vivu_album_uploader_or_owner_delete on storage.objects for delete to authenticated
using(bucket_id='vivu-trip-photos' and vivu.is_active_member(vivu.album_trip_id(name)) and
  (split_part(split_part(name,'/',2),'_',1)=auth.uid()::text or vivu.is_owner(vivu.album_trip_id(name))));
-- No UPDATE/upsert policy. Never delete storage metadata directly in SQL.
-- Require the owner to explicitly remove photos through the Storage API before
-- deleting a trip; avoids inaccessible orphan files and accidental destruction.
create function vivu.require_empty_album() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from storage.objects where bucket_id='vivu-trip-photos' and name like old.id::text||'/%')
  then raise exception 'Album còn ảnh. Hãy xóa ảnh qua Album trước khi xóa chuyến.' using errcode='23514'; end if;
  return old;
end $$;
revoke execute on function vivu.require_empty_album() from public,anon,authenticated;
create trigger trip_album_delete_guard before delete on public.trips
for each row execute function vivu.require_empty_album();
commit;
