-- One fictional onboarding template, managed only by authorized administrators.
-- The template is never a user's real trip. Copies use the existing trip
-- document/projection triggers, with independently generated IDs, and no
-- invitation or shared personal data. The request receipt makes retries safe.
set local lock_timeout='5s';

create table vivu.demo_trip_templates (
  key text primary key check (key='dalat'),
  enabled boolean not null default true,
  version integer not null default 0 check(version>=0),
  doc jsonb not null,
  updated_at timestamptz not null default now()
);
create table vivu.demo_trip_copies (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  trip_id uuid not null unique references public.trips(id) on delete cascade deferrable initially deferred,
  primary key(user_id,request_id)
);
alter table vivu.demo_trip_templates enable row level security;
alter table vivu.demo_trip_copies enable row level security;
revoke all on vivu.demo_trip_templates, vivu.demo_trip_copies from public,anon,authenticated;

-- Reject extra fields as well as wrong types. This template is a bounded
-- fictional data format, not a free-form legacy trip document.
create function vivu.assert_demo_keys(p_value jsonb, p_allowed text[]) returns void
language plpgsql immutable set search_path='' as $$
begin
  if jsonb_typeof(p_value) is distinct from 'object' then
    raise exception 'Dữ liệu mẫu không hợp lệ' using errcode='22023';
  end if;
  if exists(select from jsonb_object_keys(p_value) k where not k=any(p_allowed)) then
    raise exception 'Trường dữ liệu mẫu không hợp lệ' using errcode='22023';
  end if;
end $$;
revoke execute on function vivu.assert_demo_keys(jsonb,text[]) from public,anon,authenticated;

create function vivu.assert_demo_trip(p_doc jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare
  item jsonb;
  part jsonb;
  keys text[] := array[]::text[];
  item_keys text[];
  people text[];
  nets numeric[] := array[0,0,0,0,0,0]::numeric[];
  n numeric;
  amount numeric;
  total numeric;
  person_index integer;
  from_index integer;
  to_index integer;
  position integer;
  slot integer:=0;
begin
  perform vivu.assert_demo_keys(p_doc,array['name','place','budget','members','events','expenses','payments']);
  if octet_length(p_doc::text)>70000 then raise exception 'Dữ liệu mẫu quá lớn' using errcode='22023'; end if;
  perform vivu.assert_changed_trip_field(p_doc,null,'name','string',false,90,true);
  perform vivu.assert_changed_trip_field(p_doc,null,'place','string',false,120,true);
  perform vivu.assert_changed_trip_field(p_doc,null,'budget','number');
  perform vivu.assert_changed_trip_field(p_doc,null,'members','array');
  perform vivu.assert_changed_trip_field(p_doc,null,'events','array');
  perform vivu.assert_changed_trip_field(p_doc,null,'expenses','array');
  perform vivu.assert_changed_trip_field(p_doc,null,'payments','array');
  if jsonb_array_length(p_doc->'members')<>6
    or jsonb_array_length(p_doc->'events') not between 1 and 60
    or jsonb_array_length(p_doc->'expenses') not between 1 and 60
    or jsonb_array_length(p_doc->'payments')>60 then
    raise exception 'Mẫu cần 6 thành viên và số mục hợp lệ' using errcode='22023';
  end if;

  for item in select value from jsonb_array_elements(p_doc->'members') loop
    slot:=slot+1;
    perform vivu.assert_demo_keys(item,array['id','name']);
    perform vivu.assert_changed_trip_field(item,null,'id','string',false,2,true);
    perform vivu.assert_changed_trip_field(item,null,'name','string',false,60,true);
    if item->>'id' is distinct from 'm'||slot::text or (item->>'name') ~ '[[:cntrl:]]' then
      raise exception 'Thành viên mẫu không hợp lệ' using errcode='22023';
    end if;
    keys:=array_append(keys,item->>'id');
  end loop;
  item_keys:=array[]::text[];
  for item in select value from jsonb_array_elements(p_doc->'events') loop
    perform vivu.assert_demo_keys(item,array['id','name','day','time','placeName','place','note']);
    perform vivu.assert_changed_trip_field(item,null,'id','string',false,100,true,'^[A-Za-z0-9_-]+$');
    perform vivu.assert_changed_trip_field(item,null,'name','string',false,90,true);
    perform vivu.assert_changed_trip_field(item,null,'day','number');
    perform vivu.assert_changed_trip_field(item,null,'time','string',false,5,false,'^$|^([01][0-9]|2[0-3]):[0-5][0-9]$');
    perform vivu.assert_changed_trip_field(item,null,'placeName','string',false,120);
    perform vivu.assert_changed_trip_field(item,null,'place','string',false,200);
    perform vivu.assert_changed_trip_field(item,null,'note','string',false,2000);
    if item->>'id'=any(item_keys) or (item->>'day')::numeric not between 1 and 4 then
      raise exception 'Lịch trình mẫu không hợp lệ' using errcode='22023';
    end if;
    item_keys:=array_append(item_keys,item->>'id');
  end loop;
  item_keys:=array[]::text[];
  for item in select value from jsonb_array_elements(p_doc->'expenses') loop
    perform vivu.assert_demo_keys(item,array['id','name','day','amount','payer','people','shares','category']);
    perform vivu.assert_changed_trip_field(item,null,'id','string',false,100,true,'^[A-Za-z0-9_-]+$');
    perform vivu.assert_changed_trip_field(item,null,'name','string',false,90,true);
    perform vivu.assert_changed_trip_field(item,null,'day','number');
    perform vivu.assert_changed_trip_field(item,null,'amount','number');
    perform vivu.assert_changed_trip_field(item,null,'payer','string',false,2,true);
    perform vivu.assert_changed_trip_field(item,null,'people','array');
    perform vivu.assert_changed_trip_field(item,null,'category','string',false,80,true);
    amount:=(item->>'amount')::numeric;
    if item->>'id'=any(item_keys) or (item->>'day')::numeric not between 1 and 4
       or amount<1 or not item->>'payer'=any(keys)
       or item->>'category' not in ('Ăn uống','Di chuyển','Lưu trú','Vui chơi','Khác')
       or jsonb_array_length(item->'people') not between 1 and 6 then
      raise exception 'Chi phí mẫu không hợp lệ' using errcode='22023';
    end if;
    item_keys:=array_append(item_keys,item->>'id');
    person_index:=array_position(keys,item->>'payer');
    nets[person_index]:=nets[person_index]+amount;
    people:=array[]::text[];
    for part in select value from jsonb_array_elements(item->'people') loop
      if jsonb_typeof(part) is distinct from 'string'
         or not (part#>>'{}')=any(keys) or (part#>>'{}')=any(people) then
        raise exception 'Danh sách chia mẫu không hợp lệ' using errcode='22023';
      end if;
      people:=array_append(people,part#>>'{}');
    end loop;
    if item->'shares' is not null and jsonb_typeof(item->'shares')<>'null' then
      if jsonb_typeof(item->'shares') is distinct from 'array' then
        raise exception 'Số tiền chia riêng không hợp lệ' using errcode='22023';
      end if;
      if jsonb_array_length(item->'shares')<>cardinality(people) then
        raise exception 'Số tiền chia riêng không hợp lệ' using errcode='22023';
      end if;
    end if;
    total:=0;
    for position in 1..cardinality(people) loop
      if item->'shares' is not null and jsonb_typeof(item->'shares')='array' then
        part:=item->'shares'->(position-1);
        if jsonb_typeof(part) is distinct from 'number' then
          raise exception 'Số tiền chia riêng không hợp lệ' using errcode='22023';
        end if;
        n:=(part#>>'{}')::numeric;
        if n<0 or n>amount or n<>trunc(n) then
          raise exception 'Số tiền chia riêng không hợp lệ' using errcode='22023';
        end if;
      else
        n:=trunc(amount/cardinality(people))+case when position<=mod(amount,cardinality(people)) then 1 else 0 end;
      end if;
      total:=total+n;
      person_index:=array_position(keys,people[position]);
      nets[person_index]:=nets[person_index]-n;
    end loop;
    if total<>amount then raise exception 'Tổng chia phí mẫu không hợp lệ' using errcode='22023'; end if;
  end loop;
  perform vivu.assert_money_exposure(p_doc);
  -- Recorded fictional transfers must reduce outstanding aggregate debts.
  -- Editing expenses must either preserve validity or explicitly edit/remove
  -- affected payments in the same template update.
  for item in select value from jsonb_array_elements(p_doc->'payments') loop
    perform vivu.assert_demo_keys(item,array['from','to','amount']);
    perform vivu.assert_changed_trip_field(item,null,'from','string',false,2,true);
    perform vivu.assert_changed_trip_field(item,null,'to','string',false,2,true);
    perform vivu.assert_changed_trip_field(item,null,'amount','number');
    from_index:=array_position(keys,item->>'from');
    to_index:=array_position(keys,item->>'to');
    amount:=(item->>'amount')::numeric;
    if from_index is null or to_index is null or from_index=to_index
       or amount<1 or nets[from_index]>=0 or nets[to_index]<=0
       or amount>least(-nets[from_index],nets[to_index]) then
      raise exception 'Thanh toán mẫu vượt công nợ' using errcode='22023';
    end if;
    nets[from_index]:=nets[from_index]+amount;
    nets[to_index]:=nets[to_index]-amount;
  end loop;
end $$;
revoke execute on function vivu.assert_demo_trip(jsonb) from public,anon,authenticated;

create function public.demo_trip(p_op text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  t vivu.demo_trip_templates;
  receipt uuid;
  v_request_id uuid;
  v_trip_id uuid;
  start_date date;
  owner_name text;
  member_map jsonb:='{}'::jsonb;
  item jsonb;
  members jsonb:='[]'::jsonb;
  events jsonb:='[]'::jsonb;
  expenses jsonb:='[]'::jsonb;
  payments jsonb:='[]'::jsonb;
  mapped_id text;
  new_doc jsonb;
begin
  if uid is null then raise exception 'Đăng nhập lại' using errcode='42501'; end if;
  if jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'Dữ liệu mẫu không hợp lệ' using errcode='22023'; end if;
  if p_op in ('admin_get','admin_update') then
    perform public.require_vivu_admin();
    if p_op='admin_update' then
      perform vivu.assert_demo_keys(p_payload,array['version','enabled','template']);
      select * into t from vivu.demo_trip_templates where key='dalat' for update;
      if p_payload->'version' is distinct from to_jsonb(t.version) then
        raise exception 'Dữ liệu đã thay đổi' using errcode='40001';
      end if;
      if jsonb_typeof(p_payload->'enabled') is distinct from 'boolean' then
        raise exception 'Trạng thái mẫu không hợp lệ' using errcode='22023';
      end if;
      perform vivu.assert_demo_trip(p_payload->'template');
      update vivu.demo_trip_templates set doc=p_payload->'template',
        enabled=(p_payload->>'enabled')::boolean, version=t.version+1,updated_at=now()
        where key='dalat' returning * into t;
    else
      select * into t from vivu.demo_trip_templates where key='dalat';
    end if;
    return jsonb_build_object('enabled',t.enabled,'version',t.version,'template',t.doc,'updatedAt',t.updated_at,
      'copies',(select count(*) from vivu.demo_trip_copies));
  end if;
  if p_op='get' then
    select * into t from vivu.demo_trip_templates where key='dalat' and enabled;
    if not found or not coalesce(public.vivu_feature_enabled('demo_trips_enabled'),false) then return null; end if;
    return jsonb_build_object('enabled',true,'version',t.version,'template',t.doc);
  end if;
  if p_op is distinct from 'clone' then raise exception 'Thao tác không hợp lệ' using errcode='22023'; end if;
  perform vivu.assert_demo_keys(p_payload,array['requestId','start','ownerName','version']);
  perform vivu.assert_changed_trip_field(p_payload,null,'requestId','string',false,36,true,
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$');
  perform vivu.assert_changed_trip_field(p_payload,null,'start','string',false,10,true,'^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
  perform vivu.assert_changed_trip_field(p_payload,null,'ownerName','string',false,60,true);
  v_request_id:=(p_payload->>'requestId')::uuid;
  owner_name:=btrim(p_payload->>'ownerName');
  start_date:=(p_payload->>'start')::date;
  if start_date not between date '2000-01-01' and date '2100-12-28' or owner_name ~ '[[:cntrl:]]' then
    raise exception 'Ngày bắt đầu hoặc tên không hợp lệ' using errcode='22023';
  end if;
  -- Once a copy is committed, retrying the same request returns that copy
  -- even if the administrator subsequently disabled or edited the template.
  select c.trip_id into receipt from vivu.demo_trip_copies c
    where c.user_id=uid and c.request_id=v_request_id;
  if found then return to_jsonb(receipt); end if;
  select * into t from vivu.demo_trip_templates where key='dalat' and enabled for share;
  if not found or not coalesce(public.vivu_feature_enabled('demo_trips_enabled'),false) then
    raise exception 'Không tìm thấy mẫu' using errcode='P0002';
  end if;
  if p_payload->'version' is distinct from to_jsonb(t.version) then raise exception 'Dữ liệu đã thay đổi' using errcode='40001'; end if;
  v_trip_id:=gen_random_uuid();
  insert into vivu.demo_trip_copies(user_id,request_id,trip_id)
    values(uid,v_request_id,v_trip_id) on conflict (user_id,request_id) do nothing;
  if not found then
    select c.trip_id into receipt from vivu.demo_trip_copies c
      where c.user_id=uid and c.request_id=v_request_id;
    return to_jsonb(receipt);
  end if;
  for item in select value from jsonb_array_elements(t.doc->'members') loop
    mapped_id:=case when item->>'id'='m1' then uid::text else 'guest_'||gen_random_uuid()::text end;
    member_map:=member_map||jsonb_build_object(item->>'id',mapped_id);
    members:=members||jsonb_build_array(jsonb_build_object('id',mapped_id,
      'name',case when item->>'id'='m1' then owner_name else item->>'name' end));
  end loop;
  for item in select value from jsonb_array_elements(t.doc->'events') loop
    events:=events||jsonb_build_array((item-'day'-'id')||jsonb_build_object(
      'id',gen_random_uuid()::text,'date',start_date+(item->>'day')::int-1));
  end loop;
  for item in select value from jsonb_array_elements(t.doc->'expenses') loop
    expenses:=expenses||jsonb_build_array((item-'day'-'id'-'payer'-'people')||jsonb_build_object(
      'id',gen_random_uuid()::text,'date',start_date+(item->>'day')::int-1,
      'payer',member_map->>(item->>'payer'),'author',uid::text,
      'people',(select jsonb_agg(member_map->>person order by i)
        from jsonb_array_elements_text(item->'people') with ordinality a(person,i))));
  end loop;
  for item in select value from jsonb_array_elements(t.doc->'payments') loop
    payments:=payments||jsonb_build_array(jsonb_build_object(
      'from',member_map->>(item->>'from'),'to',member_map->>(item->>'to'),'amount',item->'amount'));
  end loop;
  new_doc:=jsonb_build_object('id',v_trip_id,'name',t.doc->'name','place',t.doc->'place',
    'start',start_date,'end',start_date+3,'owner',uid,'budget',t.doc->'budget',
    'cover','dalat','members',members,'events',events,'expenses',expenses,'payments',payments,'version',0);
  -- Clone is a trusted initial document, not a mutation of any historical
  -- payment or invitation. Standard BEFORE/AFTER validation/projection runs.
  insert into public.trips(id,doc) values(v_trip_id,new_doc);
  return to_jsonb(v_trip_id);
end $$;
revoke execute on function public.demo_trip(text,jsonb) from public,anon;
grant execute on function public.demo_trip(text,jsonb) to authenticated;

-- Seed only a fictional template. Prices are illustrative estimates in VND,
-- not current or guaranteed supplier quotes.
do $seed$
declare d jsonb:=$demo$
{
  "name": "Đà Lạt 4 ngày 3 đêm · Chuyến đi mẫu",
  "place": "Đà Lạt",
  "budget": 21000000,
  "members": [
    {"id": "m1","name": "Bạn (trưởng nhóm)"},
    {"id": "m2","name": "Minh"},
    {"id": "m3","name": "Vy"},
    {"id": "m4","name": "An"},
    {"id": "m5","name": "Hà"},
    {"id": "m6","name": "Khôi"}
  ],
  "events": [
    {"id": "a1","day": 1,"time": "06:00","name": "Khởi hành từ TP.HCM","placeName": "Điểm hẹn nhóm","place": "Quận 1, TP.HCM","note": "Đi xe 7 chỗ; chuẩn bị nước và đồ ăn nhẹ."},
    {"id": "a2","day": 1,"time": "08:30","name": "Ăn sáng trên đường","placeName": "Trạm dừng chân","place": "","note": "Bánh mì, cà phê; nghỉ khoảng 30 phút."},
    {"id": "a3","day": 1,"time": "12:30","name": "Đến Đà Lạt, ăn trưa","placeName": "Khu trung tâm","place": "Đà Lạt","note": "Bánh căn hoặc cơm niêu."},
    {"id": "a4","day": 1,"time": "14:00","name": "Nhận phòng homestay","placeName": "Homestay mẫu","place": "Phường 2, Đà Lạt","note": "Ba phòng đôi, ba đêm; chỗ ở giả định."},
    {"id": "a5","day": 1,"time": "16:30","name": "Tản bộ Hồ Xuân Hương","placeName": "Hồ Xuân Hương","place": "Đà Lạt","note": "Chụp ảnh lúc hoàng hôn."},
    {"id": "a6","day": 1,"time": "19:00","name": "Lẩu gà lá é và chợ đêm","placeName": "Chợ Đà Lạt","place": "Nguyễn Thị Minh Khai, Đà Lạt","note": "Ăn tối và thưởng thức sữa đậu nành."},
    {"id": "a7","day": 2,"time": "07:30","name": "Bánh mì xíu mại","placeName": "Khu Hòa Bình","place": "Đà Lạt","note": "Ăn sáng cùng nhóm."},
    {"id": "a8","day": 2,"time": "09:00","name": "Tham quan Thiền viện","placeName": "Thiền viện Trúc Lâm","place": "Phường 3, Đà Lạt","note": "Đi cáp treo nếu thời tiết phù hợp."},
    {"id": "a9","day": 2,"time": "12:00","name": "Ăn trưa gần Hồ Tuyền Lâm","placeName": "Hồ Tuyền Lâm","place": "Đà Lạt","note": "Nghỉ ngơi khoảng 60 phút."},
    {"id": "a10","day": 2,"time": "15:30","name": "Cafe ngắm đồi thông","placeName": "Khu hồ Tuyền Lâm","place": "Đà Lạt","note": "Ba thành viên gọi đồ uống riêng."},
    {"id": "a11","day": 2,"time": "19:00","name": "BBQ nhóm sáu người","placeName": "Khu trung tâm Đà Lạt","place": "","note": "Chia đều chi phí."},
    {"id": "a12","day": 3,"time": "07:30","name": "Ăn sáng và chuẩn bị đi xa","placeName": "Homestay mẫu","place": "","note": "Kiểm tra áo khoác, nước."},
    {"id": "a13","day": 3,"time": "09:30","name": "Thung lũng và cảnh quan","placeName": "Thung lũng Tình Yêu","place": "5–7 Mai Anh Đào, Đà Lạt","note": "Lịch trình linh hoạt theo thời tiết."},
    {"id": "a14","day": 3,"time": "12:30","name": "Ăn trưa","placeName": "Khu vực Mai Anh Đào","place": "Đà Lạt","note": "Cả nhóm nghỉ trưa."},
    {"id": "a15","day": 3,"time": "15:00","name": "Dạo vườn hoa và chụp ảnh","placeName": "Vườn hoa thành phố","place": "Đà Lạt","note": "Chụp ảnh nhóm; thử Pose Overlay."},
    {"id": "a16","day": 3,"time": "19:00","name": "Ăn tối","placeName": "Khu trung tâm","place": "Đà Lạt","note": "Lưu hóa đơn để chia tiền."},
    {"id": "a17","day": 4,"time": "07:30","name": "Ăn sáng và mua đặc sản","placeName": "Chợ Đà Lạt","place": "Đà Lạt","note": "Mứt, trà; mua quà riêng nếu cần."},
    {"id": "a18","day": 4,"time": "10:00","name": "Trả phòng","placeName": "Homestay mẫu","place": "","note": "Kiểm tra đồ đạc."},
    {"id": "a19","day": 4,"time": "11:30","name": "Ăn trưa rồi về TP.HCM","placeName": "Đường về TP.HCM","place": "","note": "Dự kiến về tối; có nghỉ giữa đường."}
  ],
  "expenses": [
    {"id": "e1","day": 1,"name": "Xe 7 chỗ khứ hồi","amount": 5400000,"payer": "m1","people": ["m1","m2","m3","m4","m5","m6"],"category": "Di chuyển","shares": null},
    {"id": "e2","day": 1,"name": "Homestay 3 đêm (3 phòng đôi)","amount": 4500000,"payer": "m2","people": ["m1","m2","m3","m4","m5","m6"],"category": "Lưu trú","shares": null},
    {"id": "e3","day": 1,"name": "Ăn sáng trên đường","amount": 300000,"payer": "m3","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e4","day": 1,"name": "Cơm niêu trưa","amount": 480000,"payer": "m4","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e5","day": 1,"name": "Lẩu gà lá é, chợ đêm","amount": 960000,"payer": "m5","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e6","day": 2,"name": "Bánh mì xíu mại","amount": 360000,"payer": "m1","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e7","day": 2,"name": "Di chuyển nội thành","amount": 280000,"payer": "m6","people": ["m1","m2","m3","m4","m5","m6"],"category": "Di chuyển","shares": null},
    {"id": "e8","day": 2,"name": "Vé cáp treo, tham quan","amount": 720000,"payer": "m3","people": ["m1","m2","m3","m4","m5","m6"],"category": "Vui chơi","shares": null},
    {"id": "e9","day": 2,"name": "Ăn trưa Hồ Tuyền Lâm","amount": 540000,"payer": "m4","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e10","day": 2,"name": "Cafe ba người (chia riêng)","amount": 240000,"payer": "m6","people": ["m2","m3","m6"],"category": "Ăn uống","shares": [90000,75000,75000]},
    {"id": "e11","day": 2,"name": "BBQ buổi tối","amount": 900000,"payer": "m2","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e12","day": 3,"name": "Xe tham quan ngoại ô","amount": 1200000,"payer": "m3","people": ["m1","m2","m3","m4","m5","m6"],"category": "Di chuyển","shares": null},
    {"id": "e13","day": 3,"name": "Bữa sáng","amount": 360000,"payer": "m4","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e14","day": 3,"name": "Bữa trưa","amount": 540000,"payer": "m5","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e15","day": 3,"name": "Vé tham quan và vườn hoa","amount": 600000,"payer": "m6","people": ["m1","m2","m3","m4","m5","m6"],"category": "Vui chơi","shares": null},
    {"id": "e16","day": 3,"name": "Lẩu tối cuối chuyến","amount": 960000,"payer": "m1","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e17","day": 4,"name": "Ăn sáng","amount": 300000,"payer": "m2","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e18","day": 4,"name": "Cơm trưa trên đường về","amount": 420000,"payer": "m4","people": ["m1","m2","m3","m4","m5","m6"],"category": "Ăn uống","shares": null},
    {"id": "e19","day": 4,"name": "Quà riêng mua chung","amount": 350000,"payer": "m5","people": ["m4","m5"],"category": "Khác","shares": [150000,200000]}
  ],
  "payments": [
    {"from": "m3","to": "m1","amount": 991667},
    {"from": "m4","to": "m1","amount": 500000}
  ]
}
$demo$::jsonb;
begin
  perform vivu.assert_demo_trip(d);
  insert into vivu.demo_trip_templates(key,doc) values ('dalat',d);
end $seed$;
