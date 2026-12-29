-- Feedback is deliberately independent of private trip content. Only the
-- submitting account and administrators can read it, through a bounded RPC.
-- No direct table access, client-controlled owner/status, or client service key.

create table vivu.feedback_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  category text not null check(category in ('bug','feature','experience')),
  title text not null check(char_length(title) between 4 and 120),
  message text not null check(char_length(message) between 10 and 2000),
  status text not null default 'new' check(status in ('new','reviewing','in_progress','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status_updated_by uuid references auth.users(id) on delete set null,
  unique(user_id,request_id)
);

create index feedback_user_recent on vivu.feedback_reports(user_id,created_at desc,id desc);
create index feedback_recent on vivu.feedback_reports(created_at desc,id desc);
create index feedback_status_recent on vivu.feedback_reports(status,created_at desc,id desc);
alter table vivu.feedback_reports enable row level security;
revoke all on vivu.feedback_reports from public,anon,authenticated;

create function vivu.feedback_json(entry vivu.feedback_reports, include_reporter boolean)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'id',entry.id,'category',entry.category,'title',entry.title,'message',entry.message,
    'status',entry.status,'createdAt',entry.created_at,'updatedAt',entry.updated_at
  ) || case when include_reporter then jsonb_build_object('reporterId',entry.user_id) else '{}'::jsonb end
$$;
revoke all on function vivu.feedback_json(vivu.feedback_reports,boolean) from public,anon,authenticated;

create function public.feedback(op text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  entry vivu.feedback_reports;
  submitted uuid;
  new_status text;
  expected_status text;
  report_title text;
  report_message text;
  category_filter text;
  status_filter text;
  search_text text;
  page_limit integer := 20;
  page_offset integer := 0;
  total_count bigint;
  entries jsonb;
  administrator boolean := false;
begin
  if actor is null then raise exception 'Cần đăng nhập' using errcode='42501'; end if;
  if op is null or op not in ('list','submit','admin_list','admin_set_status') then
    raise exception 'Thao tác phản hồi không hợp lệ' using errcode='22023';
  end if;
  -- Authorization precedes inspecting payload or report identifiers. Even a
  -- forged status update/direct RPC cannot reveal other users' reports.
  if op in ('admin_list','admin_set_status') then
    perform public.require_vivu_admin();
    administrator := true;
  end if;
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>16000 then
    raise exception 'Dữ liệu phản hồi không hợp lệ' using errcode='22023';
  end if;

  if op='submit' then
    if jsonb_typeof(payload->'requestId') is distinct from 'string'
      or (payload->>'requestId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(payload->'category') is distinct from 'string'
      or payload->>'category' not in ('bug','feature','experience')
      or jsonb_typeof(payload->'title') is distinct from 'string'
      or jsonb_typeof(payload->'message') is distinct from 'string' then
      raise exception 'Dữ liệu phản hồi không hợp lệ' using errcode='22023';
    end if;
    -- Normalize edge whitespace, preserve line breaks in the description.
    report_title:=regexp_replace(payload->>'title','^[[:space:]]+|[[:space:]]+$','','g');
    report_message:=regexp_replace(payload->>'message','^[[:space:]]+|[[:space:]]+$','','g');
    if char_length(report_title) not between 4 and 120 or report_title ~ '[[:cntrl:]]'
      or char_length(report_message) not between 10 and 2000
      or translate(report_message,E'\n\r\t','') ~ '[[:cntrl:]]' then
      raise exception 'Nội dung phản hồi không hợp lệ' using errcode='22023';
    end if;
    submitted:=(payload->>'requestId')::uuid;
    -- Serialize writes per account to make rate limits atomic. A retried
    -- identical request after a lost response never creates a duplicate.
    perform pg_advisory_xact_lock(hashtextextended('vivu.feedback:'||actor::text,0));
    select * into entry from vivu.feedback_reports where user_id=actor and request_id=submitted;
    if found then
      if entry.category is distinct from payload->>'category' or entry.title is distinct from report_title
        or entry.message is distinct from report_message then
        raise exception 'Yêu cầu đã tồn tại với nội dung khác' using errcode='40001';
      end if;
      return vivu.feedback_json(entry,false);
    end if;
    if not public.vivu_feature_enabled('feedback_enabled') then
      raise exception 'Góp ý đang tạm ngừng' using errcode='PT423';
    end if;
    if (select count(*) from vivu.feedback_reports where user_id=actor and created_at>=now()-interval '1 hour')>=5
      or (select count(*) from vivu.feedback_reports where user_id=actor and created_at>=now()-interval '24 hours')>=20 then
      raise exception 'Đã đạt giới hạn gửi góp ý' using errcode='PT429';
    end if;
    insert into vivu.feedback_reports(user_id,request_id,category,title,message)
      values(actor,submitted,payload->>'category',report_title,report_message) returning * into entry;
    return vivu.feedback_json(entry,false);
  end if;

  if op='admin_set_status' then
    new_status:=payload->>'status';
    expected_status:=payload->>'expectedStatus';
    if jsonb_typeof(payload->'id') is distinct from 'string'
      or (payload->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or new_status is null or new_status not in ('new','reviewing','in_progress','completed')
      or expected_status is null or expected_status not in ('new','reviewing','in_progress','completed') then
      raise exception 'Trạng thái phản hồi không hợp lệ' using errcode='22023';
    end if;
    select * into entry from vivu.feedback_reports where id=(payload->>'id')::uuid for update;
    if not found then raise exception 'Không tìm thấy góp ý' using errcode='P0002'; end if;
    -- A repeat of the same status is safe, but do not overwrite a concurrent
    -- administrator's different decision from stale UI state.
    if entry.status=new_status then return vivu.feedback_json(entry,true); end if;
    if entry.status is distinct from expected_status then
      raise exception 'Dữ liệu đã thay đổi' using errcode='40001';
    end if;
    update vivu.feedback_reports
      set status=new_status,updated_at=now(),status_updated_by=actor
      where id=entry.id returning * into entry;
    return vivu.feedback_json(entry,true);
  end if;

  if payload ? 'limit' then
    if jsonb_typeof(payload->'limit') is distinct from 'number' or payload->>'limit' !~ '^[0-9]{1,2}$'
      then raise exception 'Trang không hợp lệ' using errcode='22023'; end if;
    page_limit:=(payload->>'limit')::integer;
  end if;
  if payload ? 'offset' then
    if jsonb_typeof(payload->'offset') is distinct from 'number' or payload->>'offset' !~ '^[0-9]{1,5}$'
      then raise exception 'Trang không hợp lệ' using errcode='22023'; end if;
    page_offset:=(payload->>'offset')::integer;
  end if;
  if page_limit not between 1 and 50 or page_offset not between 0 and 50000 then
    raise exception 'Trang không hợp lệ' using errcode='22023';
  end if;

  if administrator then
    category_filter:=payload->>'category';
    status_filter:=payload->>'status';
    if category_filter is not null and category_filter not in ('bug','feature','experience')
      or status_filter is not null and status_filter not in ('new','reviewing','in_progress','completed') then
      raise exception 'Bộ lọc không hợp lệ' using errcode='22023';
    end if;
    if payload ? 'q' and jsonb_typeof(payload->'q') is distinct from 'string' then
      raise exception 'Tìm kiếm không hợp lệ' using errcode='22023';
    end if;
    search_text:=lower(btrim(coalesce(payload->>'q','')));
    if char_length(search_text)>120 or search_text ~ '[[:cntrl:]]' then
      raise exception 'Tìm kiếm không hợp lệ' using errcode='22023';
    end if;
  end if;
  -- Ordinary users can never alter the ownership predicate; their own list
  -- excludes reporter and admin metadata. Admin search remains literal text.
  select count(*) into total_count from vivu.feedback_reports f
    where (administrator or f.user_id=actor)
      and (category_filter is null or f.category=category_filter)
      and (status_filter is null or f.status=status_filter)
      and (not administrator or search_text='' or position(search_text in lower(f.title||' '||f.message||' '||f.user_id::text))>0);
  select coalesce(jsonb_agg(vivu.feedback_json(f,administrator) order by f.created_at desc,f.id desc),'[]'::jsonb) into entries
    from (select * from vivu.feedback_reports r
      where (administrator or r.user_id=actor)
        and (category_filter is null or r.category=category_filter)
        and (status_filter is null or r.status=status_filter)
        and (not administrator or search_text='' or position(search_text in lower(r.title||' '||r.message||' '||r.user_id::text))>0)
      order by r.created_at desc,r.id desc limit page_limit offset page_offset) f;
  return jsonb_build_object('items',entries,'total',total_count)
    || case when administrator then '{}'::jsonb
      else jsonb_build_object('enabled',public.vivu_feature_enabled('feedback_enabled')) end;
end $$;
revoke all on function public.feedback(text,jsonb) from public,anon,authenticated;
grant execute on function public.feedback(text,jsonb) to authenticated;
