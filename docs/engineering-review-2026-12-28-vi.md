# ViVu — Engineering & Product review (28/12/2026)

**Phạm vi:** kiểm tra source Next.js/React, REST API, Supabase Auth/Postgres/Storage, các luồng chính trên trình duyệt, dữ liệu lịch trình, chi phí, checklist, camera và xuất ảnh. Bản này tập trung vào lỗi có thể tái hiện, không đổi kiến trúc lớn hoặc triển khai tính năng ngoài yêu cầu. Không sử dụng tài khoản/dữ liệu production trong kiểm thử.

## 1. Thay đổi đã triển khai trong PR tích hợp

| Ưu tiên | Vấn đề / yêu cầu | Thay đổi |
| --- | --- | --- |
| P0 | Dữ liệu JSON chưa được kiểm tra đầy đủ khi gọi RPC trực tiếp | Guard ở PostgreSQL kiểm tra kiểu, kích thước, ID trùng; không thay đổi nội dung tài liệu cũ. Tăng bảo vệ cả khi bỏ qua REST. |
| P0 | Migration SQL có transaction riêng có thể ghi schema trước history | Migration 010–011 dùng transaction của Supabase CLI; CI chạy thử PostgreSQL 17 thật, cố ý lỗi ghi history và xung đột lock; `lock_timeout=5s` để fail an toàn nếu đang có giao dịch giữ lock. |
| P0 | Khi sửa khoản chi lẻ, thứ tự thành viên đổi có thể phân bổ sai 1₫ | Giữ thứ tự người chia cũ; người mới thêm sau; bảo toàn danh mục cũ không nằm trong danh sách preset. Đồng bộ giới hạn VND chính xác giữa form và backend. |
| P1 | Đăng nhập không cần username riêng | Email/mật khẩu là lựa chọn chính; đăng ký, xác nhận email, khôi phục mật khẩu; Google và mã OTP ở bên dưới. Không tự tạo bảng hoặc hash password; sử dụng Supabase Auth và phiên hiện tại. Mỗi browser Auth HTTP request có deadline 30 giây kể cả body; server Auth HTTP request 15 giây (proxy/API/callback); timeout và rate-limit ở kiểm tra phiên proxy/API được phân biệt với hết phiên. Không báo login thành công khi timeout, không tự gửi lại password/OTP. |
| P1 | Hoạt động cần tên địa điểm riêng | `placeName` tùy chọn, địa chỉ/link bản đồ giữ độc lập; dữ liệu cũ vẫn hiển thị đúng, hỗ trợ sửa, export và tìm địa điểm. |
| P1 | Tạo hoạt động từ tab Hôm nay có thể giữ ngày đã chọn trước đó | Mặc định ngày hôm nay nếu nằm trong chuyến đi; vẫn giới hạn khoảng ngày hợp lệ. |
| P1 | Mạng chậm hoặc mất phản hồi ghi khiến UI chờ hoặc người dùng ghi lặp | Giới hạn thời gian đọc/ghi API; giữ dữ liệu đã xác nhận; hiển thị lỗi, kiểm tra lại server khi không chắc ghi đã thành công (timeout, gateway 5xx, phản hồi sai schema/version); không tự retry ghi. |
| P1 | Checklist tải lỗi nhưng trông giống danh sách trống | Phân biệt đang tải / lỗi / rỗng; retry đọc; giữ danh sách cũ khi refresh lỗi; khóa chỉnh sửa nếu lần ghi trước chưa xác nhận. |
| P1 | Camera/album mất ảnh chưa lưu, lỗi thumbnail làm chậm danh sách | Cảnh báo ảnh chưa lưu, chặn điều hướng lúc upload; preview có retry, giới hạn concurrency/thời gian tải thumbnail, phân trang IndexedDB bảo toàn ảnh cũ. Cloud list/delete giới hạn chờ UI 15 giây, upload 60 giây, download ảnh 30 giây; khi rời album, hủy ngay hàng đợi thumbnail kể cả SDK không kết thúc request; mất response phải kiểm tra lại exact key trước khi retry cùng mã ảnh, `upsert:false`; xóa chưa xác nhận phải refresh, lỗi quyền rõ ràng xóa ảnh đã tải khỏi UI. |
| P1 | Gợi ý hành lý/ thời tiết suy đoán không đúng | Phân biệt Điện Biên/Biên Hòa với biển; thời tiết chỉ cho địa điểm được hỗ trợ, kiểm tra response/đơn vị/giờ dữ liệu và không hiển thị giá trị bịa khi lỗi. |
| P1 | HTTP header còn thiếu bảo vệ | Chặn nhúng trang, hạn chế base/object, no-referrer tại callback Auth, nosniff, chính sách quyền camera/mic; không tuyên bố đã có CSP nghiêm ngặt đầy đủ. |
| P2 | Chữ phụ và nút teal nhạt có tỷ lệ tương phản dưới 4,5:1 | Điều chỉnh hai color token, giữ thiết kế hiện tại; kiểm tra lại các trang và dialog ở viewport mobile. |
| P2 | Ảnh hero lớn, truy vấn danh sách chuyến còn tốn chi phí | Nén 2 ảnh JPEG khoảng 417 KB tổng; truy vấn qua index thành viên đang hoạt động, giữ kiểm tra quyền; cache thời tiết 10 phút và gom request trùng. |
| P2 | Tài liệu chưa có ảnh màn hình mới | Cập nhật ảnh thật giao diện mobile của login, signup, recovery, OTP, form hoạt động; cập nhật hướng dẫn tiếng Việt và UAT. |

## 2. Phần AI và độ tin cậy

Source hiện không gọi LLM hoặc dịch vụ sinh nội dung AI. Thời tiết lấy dữ liệu Open-Meteo; checklist dùng rules; Pose Overlay là thao tác lớp phủ ảnh/camera, không nhận diện tư thế bằng model. Vì vậy chưa có token AI để tối ưu. Bản cập nhật tiếp theo dùng chung bộ quy tắc gợi ý hành lý và Pose Overlay; dữ liệu thời tiết tự hết hạn theo mốc thời gian của chính nguồn (không chỉ mốc tải dữ liệu). Việc sửa rule sai, xác thực dữ liệu từ API, thể hiện nguồn/thời điểm và tránh giá trị giả là cách cải thiện chất lượng phù hợp hiện tại.

Nếu thêm AI sau này, người dùng cần duyệt phạm vi và chi phí trước. Đề xuất trợ lý lịch trình chỉ dùng ID hoạt động/địa điểm đã lưu, xuất JSON qua schema, kiểm tra ngày giờ và kết quả phía server; hiển thị riêng dữ liệu chưa xác minh (giờ mở cửa, giá, khoảng cách), cho người dùng duyệt bản nháp rồi mới ghi dữ liệu. Cache theo phiên bản nội dung, giới hạn request/account và chi phí, không gửi ghi chú/ảnh/chi phí riêng tư nếu không cần.

## 3. Kiểm thử và đo lường

- PR CI: lint, unit, kiểm thử DB PGlite (migrations từ baseline, permissions/RLS, duplicate IDs, dữ liệu cũ, generated types), production build, demo camera/album và production Playwright với fixture Auth/DB/Storage tại localhost. Các test mới mô phỏng mất response sau khi đã commit, API timeout, quyền bị thu hồi, thời tiết lỗi, password signup/recovery, Auth body/headers bị kẹt, thao tác ngày hôm nay và chi phí lẻ; album upload/delete đã commit nhưng mất phản hồi, exact-key reconcile, quyền bị từ chối, rời album trong lúc một ảnh tải bị kẹt.
- Job PostgreSQL 17 + Supabase CLI 3.8.0 dùng database dùng một lần: áp dụng 001–009, xác nhận lock chờ quá 5 giây báo SQLSTATE 55P03 không để lại schema/history, rồi cố ý lỗi ghi history ở 010 và 011 để kiểm tra rollback, retry thành công, giữ nguyên JSON mẫu và kiểm tra history/dry-run. Không cần secrets production.
- Benchmark PGlite tổng hợp (2.500 chuyến, 10.000 membership, 12 hoạt động/chuyến): median truy vấn danh sách mẫu 52,654 ms → 20,620 ms (~2,55 lần). Không suy rộng thành latency production; cần đo trên staging với dữ liệu đại diện.
- Đo bundle dashboard demo trên Chromium mobile 390×844 bằng `npm run measure:bundle` (cold session, chờ tải trước màn lịch trình): baseline 229.318 → bản tích hợp cuối 232.299 bytes JS nén (+2.981 bytes, +1,30%); 10 scripts ở cả hai. Đây là chi phí nhỏ của các kiểm tra mới, không phải giảm JS ban đầu.
- Hai ảnh `dalat.jpg` và `clouds.jpg`: tổng 773.107 → 356.289 bytes (giảm khoảng 54%). Không đồng nghĩa toàn bộ trang tải nhanh hơn 54%.
- `npm audit` không báo advisory đã biết trong lockfile khi kiểm tra. Đây không thay thế review quyền, secret, cấu hình dịch vụ và kiểm thử thực tế.
- Kiểm tra responsive demo 10 route (dashboard, 5 tab, checklist, summary, profile/settings) × 4 viewport 320, 390, 768 và 1280 px: 40 màn hình không có horizontal overflow toàn trang hoặc JavaScript page error. Xem ảnh màn hình login và hoạt động riêng trong user guide.
- Kiểm tra tự động axe-core theo các tag WCAG 2.0/2.1 A/AA trên 10 route demo + 3 dialog (13 trạng thái): trước sửa có 58 node báo tương phản thấp; sau điều chỉnh token không còn violation tự động phát hiện ở 13 trạng thái. Vẫn có một số mục cần review thủ công; không khẳng định compliance WCAG đầy đủ.
- Browser fixture/chromium không xác minh Safari iOS thật, Chrome Android thật, email/Google/Storage/Realtime hosted, hoặc tốc độ mạng của người dùng production.

## 4. Trước khi release

1. Review PR tích hợp vào `main`, chỉ merge khi cả CI và PostgreSQL migration job đều xanh. Không cần merge PR audit riêng đã được đưa vào PR tích hợp.
2. Trên Supabase, đảm bảo Email provider và Allow new users bật; Confirm email bật; mật khẩu tối thiểu 8 ký tự. Các template Confirm signup, Magic Link và Reset Password dùng mã `{{ .Token }}`; giữ URL callback đã allowlist. SMTP mặc định chỉ phù hợp thử nghiệm hạn chế, dùng SMTP riêng nếu phục vụ người dùng ngoài nhóm dự án. Không thêm secret/service-role key vào mã frontend. Xem [hướng dẫn Auth](phase4-auth.md).
3. Trên staging/applied database, chạy audit chỉ đọc `supabase/learning/trip_document_preflight.sql`, kiểm tra báo cáo tổng hợp và chuẩn bị backup có thể khôi phục. Migration 010/011 chỉ mở rộng/kiểm soát ghi mới, không sửa migration 001–009. Không chạy SQL Editor để áp dụng migration hoặc baseline thủ công lần nữa.
4. Sau merge chọn Actions → ViVu CD (manual) → Run workflow → `main` sau khi ViVu CI xanh (xem [luồng hiện hành](ci-cd-vi.md)); nếu có pending 010/011 phải tích `confirm_database_changes` sau khi đã review SQL. Chờ check và duyệt production bằng tay. CD chạy dry-run, migration, kiểm tra history rồi deploy Vercel; không tự chạy khi merge PR.
5. Smoke test production sau khi người dùng duyệt release: signup/verify và password login, reset (password cũ không còn dùng được), Google/OTP hiện có, xem/sửa hoạt động cũ và tên địa điểm mới, kiểm tra quyền hai tài khoản, album + checklist, chi phí và xuất lịch. Thử trên iPhone Safari và Android Chrome.

## 5. Việc còn lại và đề xuất ưu tiên (chưa triển khai)

**P0 — Release safety:** kiểm tra settings/SMTP và migration trên Supabase staging, bảo đảm backup/recovery có thể sử dụng. Xác minh tài khoản hiện có vẫn đăng nhập được, không đưa dữ liệu cá nhân vào fixture.

**P1 — QA thực tế:** đo LCP/INP và latency trên mạng di động, Realtime giữa hai thiết bị, camera permissions/pinch/rotate/Share trên iOS/Android, lỗi mạng kéo dài và session expiry. SDK Storage upload/remove hiện không nhận AbortSignal, nên sau timeout thao tác có thể vẫn đang chạy: chỉ xác nhận qua đọc lại object, không tự retry. Chú ý request ghi mà mất kết nối vẫn có thể đã chạy phía server; hộp thoại phải yêu cầu kiểm tra lại dữ liệu thay vì nhấn lưu liên tục. Không thể bảo đảm bắt mọi thao tác Back của trình duyệt khi ảnh chưa lưu.

**P1 — Chi phí/hiệu năng album:** thumbnail hiện được tạo tại thiết bị từ blob ảnh gốc, tải theo viewport và tuần tự để giảm RAM nhưng vẫn tốn bandwidth đọc ảnh gốc. Đánh giá trên staging việc tạo thumbnail 480px khi capture và lưu object riêng tư (hoặc image transform được hỗ trợ), ước lượng storage/egress và policy xóa/thu hồi quyền trước khi đổi cấu trúc. Không thay đổi bucket hiện tại trong đợt này. Đo tần suất polling/Realtime, Auth/API latency thực tế trước khi giảm fallback refresh hoặc đổi cách xác thực; tránh đổi trade-off độ tin cậy/bảo mật chỉ để giảm request.

**P1 — Bộ lịch offline:** đầu tiên xuất HTML di động hoặc TXT/PDF sạch, sau đó cân nhắc PWA opt-in lưu lịch trình, địa chỉ và ghi chú có chọn lọc. Không tự cache hóa đơn, thành viên và ảnh riêng tư; có xóa offline khi đăng xuất và thông báo thời điểm đồng bộ. Đề xuất ưu tiên hơn chức năng AI vì có ích ngay với khách đi du lịch, không phát sinh phí inference.

**P1 — Trợ lý lịch trình có kiểm chứng:** lập bản nháp tối ưu thứ tự/thời gian từ các hoạt động đã có, đánh dấu giả định, xác nhận trước khi ghi. Chưa chọn provider/hạn mức chi phí.

**P2 — Bình chọn nhóm:** thành viên đề xuất địa điểm/ngày giờ và vote; không tự thay lịch khi chưa chốt.

**P2 — OCR hóa đơn:** ảnh → bản nháp số tiền/ngày/danh mục; xác nhận và kiểm tra trùng trước khi lưu. Cần quy định lưu/xóa ảnh và kiểm soát quyền trước khi thực hiện.

Xem [plan triển khai và acceptance chi tiết](product-roadmap-proposals-vi.md). Các tính năng mới, thay đổi kiến trúc hoặc giao diện lớn ở mục 5 phải được người dùng duyệt plan/mockup trước. Các bản phác thảo offline + trợ lý lịch trình được gửi riêng để review.
