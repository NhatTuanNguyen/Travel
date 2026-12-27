# ViVu — Giai đoạn 3: Tích hợp Supabase

## Mục tiêu

Giữ giao diện và API RPC của ViVu, tách cấu hình và Supabase client, chuẩn bị kiểu dữ liệu từ database quan hệ giai đoạn 2, và có cách kiểm tra kết nối đúng quyền trên staging. Không chuyển sang REST CRUD, OAuth, route protection hay realtime trong giai đoạn này.

### Luồng xử lý

```mermaid
flowchart LR
  UI["Next.js client UI"] --> C["Browser Supabase SSR client"]
  C --> A["Supabase Auth (OTP hiện có)"]
  UI -->|"Bearer user JWT"| R["POST /api/travel"]
  R --> S["Request-scoped bearer client"]
  S --> D["public.travel RPC"]
  D --> J["public.trips JSONB"]
  J -->|"same transaction"| V["vivu relational projection"]
  CK["Cookie server client (Phase 4 foundation)"] -.-> A
```

- `app/lib/supabase/config.ts`: cả hai env rỗng → demo; cấu hình URL/key đầy đủ → live; sai hoặc thiếu một giá trị → lỗi, không tự chuyển sang demo.
- `browser.ts`: dùng `@supabase/ssr` và kiểu `Database`. Session lưu trong cookie thay vì chỉ localStorage; người dùng từ phiên cũ có thể cần đăng nhập lại một lần. Demo data vẫn lưu ở khóa localStorage cũ, không tự nhập vào tài khoản thật.
- `server.ts`: tạo client mới cho mỗi request. Route hiện tại vẫn nhận JWT từ header Bearer, Supabase xác thực JWT và RLS/RPC kiểm quyền. Cookie client dùng trong Route Handler/Server Action ở bước sau, không coi cookie/getSession là bằng chứng authorization. Proxy refresh và bảo vệ trang dành cho Phase 4.
- `travel-request.ts` và Route Handler: validate JSON, tên thao tác và token, trả 401/403/400 phù hợp, 503 khi chưa cấu hình hoặc upstream unavailable, không cache response.
- `database.types.ts`: snapshot TypeScript tạo lại từ migration SQL bằng PGlite; có public/vivu, Row/Insert/Update, same-schema FK và RPC được sử dụng. SQL vẫn có quyền quyết định FK, constraints/RLS. Sau khi staging được kết nối, nên tạo lại types bằng Supabase CLI chính thức.
- `scripts/check-public-env.mjs`: kiểm tra cấu hình trước Next dev/build để ngăn dùng nhầm secret/service-role key trong browser bundle. Không in key.

## 1. Tạo staging trong Supabase

1. Mở [Supabase Dashboard](https://supabase.com/dashboard). Tạo một project development, ví dụ `vivu-dev`, giữ DB password riêng. Không gửi secret hoặc token qua chat.
2. SQL Editor: trên database mới chạy theo thứ tự `001_travel.sql`, `002_legacy_payment_guard.sql`, `003_relational_shadow.sql`. Nếu có database cũ, xác định migration đã chạy và áp dụng phần còn thiếu. Trước khi chạy migration có dữ liệu, sao lưu và đối soát theo [Phase 2](phase2-database.md).
3. Tại Settings/Data API, nếu cần kiểm tra trực tiếp projection quan hệ, thêm **vivu** vào danh sách Exposed schemas. Không cấp thêm quyền DML hoặc mở rộng quyền cho anon: migration 003 đã giới hạn SELECT của authenticated bằng RLS. Giữ API demo/legacy vẫn hoạt động kể cả khi chưa expose vivu.
4. Authentication: bật Email và cấu hình template chứa OTP `{{ .Token }}` như README cũ. Chỉ dùng tài khoản thử nghiệm cho giai đoạn này. Thiết lập SMTP/OAuth và session refresh hoàn chỉnh ở giai đoạn 4.

## 2. Kết nối từ VS Code

Tại thư mục repo:
```powershell
npm.cmd ci
Copy-Item .env.example .env.local
```
Trong Supabase, mục **Connect** lấy project URL và publishable key. Điền vào file `.env.local`:
```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```
Không dùng secret key, service_role hoặc database password. Publishable/legacy anon key có thể public, bảo mật dữ liệu dựa trên RLS và quyền RPC. `.env.local` bị gitignore. Biến NEXT_PUBLIC được inline trong bản build; khi đổi project phải restart dev hoặc rebuild production.

```powershell
npm.cmd run dev
```
Mở /trips: cả hai biến rỗng hiển thị demo; cấu hình đúng hiển thị đăng nhập. Nếu sai một biến, predev báo lỗi thay vì show nhầm data demo. Không chạy thêm dev server nếu đang có một server.

## 3. Sinh TypeScript types

Offline, không cần Supabase thật:
```powershell
npm.cmd install --prefix .tools/phase2 --no-save @electric-sql/pglite@0.6.4
npm.cmd run types:db
node supabase/learning/generate-local-types.mjs --check
```

Khi staging đã có migration, dùng CLI chính thức (đăng nhập trên máy bạn):
```powershell
npx supabase login
npx supabase gen types typescript --project-id YOUR_PROJECT_REF --schema public,vivu | Out-File -FilePath app/lib/supabase/database.types.ts -Encoding utf8
```
Kiểm tra diff trước khi commit. CLI có thể bổ sung thông tin schema mà snapshot offline không chứa. Không dùng database password hay service_role để generate trong frontend.

## 4. Kiểm tra

### Offline (không gọi dịch vụ thật)

```powershell
npm.cmd test
npm.cmd run lint
npx tsc --noEmit
npm.cmd run test:supabase:http
npm.cmd run build
```

HTTP test khởi động Next dev và một mock Supabase trên loopback port tạm, chạy qua đúng `POST /api/travel`. Kiểm tra header user token, key giả, RPC list/save, malformed JSON/unknown op, 401/403, lỗi nghiệp vụ 400, upstream không khả dụng 503 và no-store. Mock không thay thế kiểm thử Auth/PostgREST thật. SQL tests phase2 vẫn chạy riêng qua PGlite.

**Kết quả trên bản sao cloud:** 7 unit test pass; ESLint, TypeScript và production build pass; type generator reproducibility pass; 22 SQL regression checks pass; HTTP mock test pass. Production demo /trips render client shell và API trả 503 khi không cấu hình. Chưa có project Supabase thật để chạy end-to-end với OTP, PostgREST và dữ liệu staging.

### Staging (người dùng tự chạy sau khi tạo project)

1. Đăng nhập tài khoản thử nghiệm bằng OTP trên localhost. Tạo một chuyến có tên dễ nhận diện, thêm hoạt động/chi phí rồi refresh. Xác nhận data không biến mất và không lẫn với demo.
2. SQL Editor: đối chiếu `public.trips.doc` với `vivu.trips`, `vivu.activities`, `vivu.expenses` và `vivu.expense_shares`. Có thể dùng query reconciliation trong phase2.
3. Với tài khoản thứ hai chưa được mời, xác minh không thấy chuyến. Mời và join theo chức năng cũ, kiểm tra thấy đúng dữ liệu; gỡ rồi xác minh trở lại không thấy. Chỉ sử dụng dữ liệu test.
4. Kiểm tra trực tiếp RPC và schema read-only cho một tài khoản bằng lệnh sau nếu đã expose vivu. Script yêu cầu bạn xác nhận URL staging, email tài khoản có sẵn, tự nhập OTP trên máy, không lưu session hoặc in dữ liệu chuyến.
```powershell
npm.cmd run check:supabase -- --staging
```
Script gửi OTP khi người chạy xác nhận, sau đó so sánh ID/version mà RPC và bảng quan hệ trả về. Nếu cả hai rỗng, tạo chuyến test rồi chạy lại. Script không ghi dữ liệu nghiệp vụ.

5. Giữ URL project staging riêng khỏi Vercel production. Chưa thực hiện Phase 4 (proxy refresh, OAuth, route protection).

## Tài liệu tham khảo

- [Supabase SSR client](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs)
- [Supabase API và custom schemas](https://supabase.com/docs/guides/api/using-custom-schemas)
- [Database type generation](https://supabase.com/docs/guides/api/rest/generating-types)

## Kiến thức phỏng vấn

1. **Publishable key vs service-role:** publishable key công khai; JWT user và RLS kiểm quyền. Service-role bypass RLS nên tuyệt đối không vào frontend.
2. **Browser/server client:** browser duy trì session, server tạo client theo request để tránh rò dữ liệu hoặc token giữa người dùng.
3. **Cookie vs Bearer:** cookie hỗ trợ SSR, Bearer giữ API contract hiện tại. Server không tin dữ liệu từ getSession để quyết định authorization.
4. **Type safety:** schema SQL là source of truth; generated types giúp lỗi contract hiện tại compile time.
5. **Environment separation:** project dev/staging riêng, cấu hình ngoài Git, offline test không thay thế test end-to-end hosted.
