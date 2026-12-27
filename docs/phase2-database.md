# ViVu — Giai đoạn 2: Database quan hệ

## 1. Kiến trúc và phạm vi

Baseline: GitHub `main` commit `558d998`. Giai đoạn 1 hiện lưu một JSONB Document cho mỗi chuyến đi trong `public.trips`, thông qua RPC `public.travel(op, payload)`. Đã đọc AGENTS.md, model, form, hook, API, migration, README và test. Không liên kết database production trong quá trình triển khai.

| JSONB hiện tại | Database quan hệ |
|---|---|
| Đọc toàn bộ chuyến đơn giản, phiên bản và lock chung | Truy vấn độc lập chi phí, lịch, thành viên, danh mục |
| Mọi thay đổi phải ghi lại document | Có thể ghi transaction theo nghiệp vụ trong tương lai |
| Ràng buộc chủ yếu do JS và RPC kiểm tra | PK, FK, UNIQUE, CHECK và constraint trigger bảo vệ dữ liệu |
| Khó JOIN, lập index và kiểm tra chính xác quan hệ | JOIN, GROUP BY, index và RLS có thể kiểm soát theo thực thể |
| Linh hoạt khi prototype | Nhiều bảng, cần migration và kế hoạch chuyển đổi |

### Quyết định: chuyển đổi theo từng bước thay vì thay bảng ngay

- `002_legacy_payment_guard.sql`: Sửa lỗi có sẵn trong RPC 001. Kiểm thử thực tế cho thấy biểu thức `d->'payments' @> old_doc->'payments'` thiếu dấu ngoặc khiến PostgreSQL hiểu thành toán tử JSON trên boolean. Thay bằng so sánh prefix chính xác để giữ lịch sử append-only, gồm cả các khoản có giá trị trùng nhau.
- `003_relational_shadow.sql`: Tạo schema **vivu**, giữ nguyên `public.trips` và chữ ký của RPC. Backfill và trigger đồng bộ một chiều từ JSONB đến bảng quan hệ, cùng transaction với thao tác cũ. Không đổi frontend, API hoặc demo LocalStorage.
- Phase 2 chỉ cho người dùng đọc projection theo RLS; không cho ghi trực tiếp vào các bảng vivu. Phase 3–5 mới chuyển sang đọc/ghi schema mới, tránh hai nguồn ghi gây mất dữ liệu.
- Database test PGlite (PostgreSQL chạy WASM) có auth shim và roles; chưa phải Supabase Auth/PostgREST thực tế. Không khẳng định migration 001 đã được áp dụng ở production; GitHub không chứng minh deployment.

## 2. ERD

```mermaid
erDiagram
  AUTH_USERS ||--o| PROFILES : has
  LEGACY_TRIPS ||--|| TRIPS : mirrors
  PROFILES o|--o{ TRIP_MEMBERS : identifies
  TRIPS ||--o{ TRIP_MEMBERS : contains
  TRIP_MEMBERS ||--o| TRIPS : owns_per_trip
  TRIPS ||--o{ ACTIVITIES : schedules
  TRIPS ||--o{ EXPENSES : records
  EXPENSE_CATEGORIES ||--o{ EXPENSES : classifies
  TRIP_MEMBERS ||--o{ EXPENSES : pays
  TRIP_MEMBERS ||--o{ EXPENSES : enters
  EXPENSES ||--|{ EXPENSE_SHARES : splits
  TRIP_MEMBERS ||--o{ EXPENSE_SHARES : bears
  TRIPS ||--o{ SETTLEMENTS : records
  TRIP_MEMBERS ||--o{ SETTLEMENTS : sends
  TRIP_MEMBERS ||--o{ SETTLEMENTS : receives
  TRIPS ||--o{ TRIP_INVITES : issues
  TRIP_MEMBERS ||--o{ TRIP_INVITES : creates
  PROFILES ||--o{ FAVORITE_TRIPS : saves
  TRIPS ||--o{ FAVORITE_TRIPS : saved
```

**1–1:** auth.users → profiles (chỉ có profile khi tài khoản thực sự tồn tại). **1–n:** trips → activities, expenses, settlements. **n–n:** profiles ↔ trips qua trip_members; expenses ↔ trip_members qua expense_shares; profiles ↔ trips qua favorite_trips. Thành viên lịch sử không có tài khoản vẫn được bảo toàn bằng member_key. Chủ chuyến được xác định duy nhất bởi trips.owner_key (FK tới thành viên cùng chuyến), không lưu role trùng lặp. FK deferred cho phép tạo chuyến rồi tạo chủ chuyến trong cùng transaction.

## 3. Data dictionary

Ký hiệu: PK primary key, FK foreign key, UQ unique; NN NOT NULL. Cột không ghi NN/PK có thể NULL. Mọi bảng dưới đây thuộc schema `vivu`, ngoại trừ auth.users và public.trips do migration 001/Supabase quản lý. Không thêm default thời gian cho dữ liệu lịch sử chưa có timestamp.

| Bảng | Cột | Kiểu | Ràng buộc, default, ý nghĩa |
|---|---|---|---|
| profiles | user_id | uuid | PK, FK auth.users, cascade delete |
| profiles | display_name | text | NN, không rỗng |
| profiles | avatar_url | text | URL avatar tùy chọn |
| trips | id | uuid | PK, FK public.trips, cascade delete; giữ ID cũ |
| trips | owner_key | text | NN, FK (id, owner_key) → trip_members, deferred; chủ chuyến active |
| trips | name | text | NN, không rỗng |
| trips | destination | text | NN, default '' |
| trips | start_date | date | NN |
| trips | end_date | date | NN, từ start_date đến start_date + 365 |
| trips | budget_vnd | bigint | 0 đến Number.MAX_SAFE_INTEGER; NULL chưa đặt |
| trips | cover_url | text | NULL khi thiếu hoặc rỗng |
| trips | time_zone | text | NN, default và CHECK Asia/Ho_Chi_Minh |
| trips | currency | text | NN, default và CHECK VND |
| trips | version | integer | NN, default 0, không âm, giữ optimistic locking |
| trip_members | trip_id | uuid | PK cùng member_key, FK trips cascade |
| trip_members | member_key | text | PK, ID gốc không rỗng |
| trip_members | profile_id | uuid | FK profiles set null, UQ (trip_id,profile_id), phải khớp member_key nếu có |
| trip_members | display_name | text | NN, không rỗng, giữ tên theo chuyến |
| trip_members | is_removed | boolean | NN default false; không xóa lịch sử khi rời |
| trip_members | joined_at | timestamptz | NULL nếu chưa biết ngày tham gia |
| trip_members | left_at | timestamptz | NULL nếu chưa biết, chỉ có giá trị khi removed |
| trip_members | source_order | integer | NN > 0, UQ trong chuyến, thứ tự legacy |
| activities | trip_id | uuid | PK với activity_key, FK trips cascade |
| activities | activity_key | text | PK, ID gốc kể cả dạng chuỗi |
| activities | name | text | NN, không rỗng |
| activities | activity_date | date | NN, trong thời gian chuyến (trigger) |
| activities | activity_time | time | NULL nếu chưa chốt giờ, giờ Việt Nam |
| activities | place | text | NN default ''; giữ địa điểm hoặc link cũ |
| activities | note | text | NN default '' |
| activities | source_order | integer | NN > 0, UQ trong chuyến |
| expense_categories | code | text | PK: food, transport, lodging, entertainment, other |
| expense_categories | label | text | NN UQ, tên hiển thị tiếng Việt |
| expenses | trip_id | uuid | PK với expense_key, FK trips cascade |
| expenses | expense_key | text | PK, ID cũ |
| expenses | name | text | NN, không rỗng |
| expenses | expense_date | date | NN; có thể trước/sau chuyến (UI cũ cho phép) |
| expenses | amount_vnd | bigint | NN, số nguyên dương, <= JS safe integer |
| expenses | category_code | text | NN, FK expense_categories, NO ACTION khi xóa |
| expenses | category_raw | text | Nhãn cũ tùy chọn; nhãn không nhận diện xếp other |
| expenses | payer_key | text | NN, composite FK tới thành viên cùng chuyến |
| expenses | author_key | text | NN, composite FK tới thành viên cùng chuyến |
| expenses | source_order | integer | NN > 0, UQ trong chuyến |
| expense_shares | trip_id | uuid | PK với expense_key, member_key; composite FK |
| expense_shares | expense_key | text | PK, FK (trip_id,expense_key) cascade khi xóa expense |
| expense_shares | member_key | text | PK, FK (trip_id,member_key), NO ACTION khi xóa |
| expense_shares | share_order | integer | NN > 0, UQ trong khoản chi, dùng để chia phần dư |
| expense_shares | amount_vnd | bigint | NN ≥ 0, tổng tất cả phần chia = amount_vnd của expense |
| settlements | trip_id | uuid | PK với source_order; FK trips cascade |
| settlements | source_order | integer | PK > 0, giữ từng lần ghi nhận kể cả trùng số tiền |
| settlements | from_key | text | NN, composite FK thành viên cùng chuyến |
| settlements | to_key | text | NN, composite FK thành viên cùng chuyến; khác from_key |
| settlements | amount_vnd | bigint | NN, nguyên dương, <= JS safe integer |
| settlements | recorded_at | timestamptz | NULL khi legacy không có timestamp |
| trip_invites | token | uuid | PK, mã mời cũ |
| trip_invites | trip_id | uuid | NN, FK trips cascade; tối đa một token chưa revoke |
| trip_invites | created_by_key | text | NN, composite FK member deferred, chủ chuyến theo RPC cũ |
| trip_invites | created_at | timestamptz | NULL vì lịch sử 001 không có |
| trip_invites | expires_at | timestamptz | NN, sau created_at nếu có |
| trip_invites | revoked_at | timestamptz | NULL nếu chưa revoke; thời điểm sync nếu bị thay/thu hồi |
| favorite_trips | user_id | uuid | PK với trip_id; FK profiles cascade |
| favorite_trips | trip_id | uuid | PK, FK trips cascade |
| favorite_trips | created_at | timestamptz | NN default now() |

Mặc định các FK không ghi cascade/set null là NO ACTION, ngăn mất lịch sử. Khi xóa toàn bộ chuyến hợp lệ (API hiện chưa hỗ trợ), cascade dọn dữ liệu con. Demo LocalStorage có các ID chuyến dạng chuỗi, không tự động nhập vào tài khoản thật; migration chỉ đọc public.trips có id UUID. Member/activity/expense key cũ dạng chuỗi vẫn được bảo toàn.

## 4. Tính toàn vẹn, quyền và hiệu năng

- Một CHECK chỉ thấy một hàng: ngày về, số tiền, from ≠ to. Composite FK ngăn dùng thành viên ở chuyến khác. CHECK không phù hợp kiểm tổng nhiều dòng; constraint trigger deferred kiểm cuối transaction để không từ chối trạng thái tạm thời.
- Ghi dữ liệu vẫn qua public.travel với row lock, version check. Trigger projection và source cùng transaction; lỗi rollback cả hai. Tạo chuyến và chủ chuyến cùng transaction, ghi khoản chi và shares cùng transaction.
- Chia đều VND: floor(amount/n) + 1 cho các vị trí đầu tới remainder. Cho phép share 0 đồng khi tổng tiền nhỏ hơn số người. Không loại người đã rời khỏi lịch sử cũ.
- RLS bật tất cả bảng. Thành viên đang active đọc chuyến, lịch, chi và lịch sử; người ngoài và thành viên đã rời không đọc được; mã mời chỉ chủ chuyến đọc; profile chỉ tài khoản của chính mình; bảng danh mục cho authenticated đọc. Không cấp quyền DML ở schema vivu. Helper SECURITY DEFINER dùng search_path rỗng và chỉ cấp execute cho check quyền cần dùng; sync và helper kiểm dữ liệu không public. Schema riêng không tự động xuất hiện trên Supabase REST.
- Index: membership đang active (member_key, trip_id), activities (trip_id,date,time,order), expenses (trip_id,date), expenses (trip_id,category), shares và settlements theo thành viên. PK/composite UQ đã có index tự động. Không tạo mọi index có thể, vì mỗi index làm ghi và lưu trữ tốn hơn.
- Giai đoạn 2 rebuild toàn bộ projection của một chuyến mỗi lần save để tương thích API document; O(n) theo số dòng và tốn write. Giai đoạn 5 nên ghi theo entity, giữ idempotency key riêng cho settlement mới, không tiếp tục rebuild. Không coi bản shadow là kiến trúc ghi production hoàn chỉnh.

## 5. Chạy trên môi trường thử nghiệm

### Kiểm tra offline trong VS Code

Ở thư mục repo trên PowerShell, dùng Node 22+:
```powershell
npm.cmd install --prefix .tools/phase2 --no-save @electric-sql/pglite@0.6.4
node supabase/tests/phase2.mjs
npm.cmd test
```
PGlite cài riêng trong `.tools` (đã gitignore), không thay application dependency. Test chạy PostgreSQL engine in-memory, ba database độc lập và không sử dụng Supabase URL/key. Nếu chạy ở thư mục khác, đặt VIVU_PG_TEST_ROOT tới thư mục có package.json/node_modules của test.

### Chạy với Supabase staging, không chạy production ngay

1. Kiểm tra migration 001 có chưa, `select to_regclass('public.trips'), to_regprocedure('public.travel(text,jsonb)');`. Kiểm tra backup và export database thử nghiệm. Không chạy lại 001 khi đã có.
2. Database mới: áp dụng 001 → 002 → 003 theo thứ tự. Database cũ: áp dụng 002 → 003. Không chạy lại migration đang tồn tại; dùng lịch sử migration. 003 lock public.trips ngắn hạn trong transaction, nên dự kiến chạy khi ít lưu hoặc trên staging.
3. 003 backfill, nếu dữ liệu bất hợp lệ thì báo trip ID và rollback toàn migration. Không xóa/sửa dữ liệu cũ tự động. Kiểm tra dữ liệu legacy thực tế trước khi sửa riêng bất thường.
4. Chạy `supabase/learning/phase2_seed.sql` chỉ trên database thử nghiệm. Chạy hai lần không tạo duplicate. File `phase2_queries.sql` minh họa JOIN, GROUP BY, tổng chi, balance và đối soát.
5. So sánh JSONB trước/sau và projection: version, số thành viên, event, expense, payment, tổng tiền, tổng share. Dùng hai tài khoản Supabase thực: create, join, save, remove; kiểm tra REST/RLS, quyền token, version conflict. Chưa thực hiện phần hosted này.
6. Rollback nếu cần: export dữ liệu chỉ có trên schema vivu (nếu có) rồi chạy riêng `phase2_rollback.sql` khi đã được phép. Nó bỏ trigger và schema shadow, giữ public.trips và RPC 002 đã sửa. Vì không đổi nguồn ghi, dữ liệu nguồn không cần restore.

## 6. Kết quả và giới hạn

Bài test offline kiểm tra nâng cấp, cài mới, seed lặp lại, split 600,000 + 400,000, thanh toán Minh 300,000 làm Lan còn nhận 400,000; chi phí vẫn 1,000,000; chia 11 → 6/5; lỗi ràng buộc rollback; các thao tác RPC cũ, RLS, stale version, xóa thành viên, tính append-only và rollback migration. Xem log bằng cách chạy bộ test.

**Chưa xác minh:** migration history/production data của Supabase; OTP thực tế; PostgREST schema exposure; đa phiên đồng thời, performance trên dữ liệu lớn; deploy; local checkout chưa push. Không kết nối production. Favorites để trống vì bản cũ lưu localStorage; chưa chuyển tự động. Timestamps cũ không biết nên để NULL. Không sửa Next.js frontend ở giai đoạn này.

## 7. Kiến thức phỏng vấn

1. **Normalization:** tách dữ liệu theo trách nhiệm, khóa và quan hệ, giảm lặp và inconsistency.
2. **Foreign keys:** PK composite theo chuyến đảm bảo người trả/người chia thực sự thuộc chuyến đó.
3. **Transactions:** all-or-nothing khi tạo chi phí + phần chia. Deferred constraint kiểm tổng tại commit thay vì từng row trung gian.
4. **RLS:** user phải có quyền trên từng dòng, ngay cả khi truy cập từ API; không thay cho kiểm tra nghiệp vụ. Row lock + version check giúp cạnh tranh ghi.
5. **Migration:** expand/contract; giữ API cũ, backfill, đối soát, chỉ chuyển read/write sau khi ổn định. Không drop JSONB trước khi xác minh và có đường rollback.
