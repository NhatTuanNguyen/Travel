# ViVu

## Dành cho người dùng và nhóm kiểm thử

- [Hướng dẫn sử dụng ViVu bằng tiếng Việt (tất cả tính năng)](docs/user-guide-vi.md)
- [Bộ test case UAT thủ công và kết quả mong đợi](docs/uat-test-cases-vi.md)
- [Thiết lập tài khoản và vận hành Admin an toàn](docs/admin-setup-vi.md)
- [Dùng và quản lý chuyến đi mẫu Đà Lạt](docs/demo-trip-vi.md)
- [Gửi và quản lý góp ý người dùng](docs/feedback-vi.md)
- [Engineering & Product review, kế hoạch release và ưu tiên tiếp theo](docs/engineering-review-2026-12-28-vi.md)

Ảnh bìa minh họa được lưu trong `public`. Nguồn ảnh gồm [đồi thông Đà Lạt](https://bna.1cdn.vn/2023/06/22/uploaded-hienluongbna-2023_06_22-_316412159-2079350315590528-5805605077484543079-n-1692.jpg), [Hội An](https://www.cestee.fr/images/99/99/179999-1200.jpg) và các ảnh Unsplash [bãi biển](https://images.unsplash.com/photo-1519046904884-53103b34b206), [vịnh](https://images.unsplash.com/photo-1528127269322-539801943592), [hồ](https://images.unsplash.com/photo-1470770841072-f978cf4d019e), [biển](https://images.unsplash.com/photo-1518837695005-2083093ee35b), [mây](https://images.unsplash.com/photo-1640407388440-5f5ed318829f).

Webapp quản lý chuyến đi. Node 22.24+, npm. Cài gói bằng npm ci, chạy npm run dev và mở http://localhost:3000/trips. Chạy npm test, npm run lint, npm run build để kiểm tra.

## Chế độ cá nhân
Khi thiếu cấu hình Supabase, web sử dụng dữ liệu mẫu và localStorage của trình duyệt. Dữ liệu này không được chuyển tự động vào tài khoản thật.

## Kết nối Supabase
1. Tạo project staging. Với database staging mới, áp dụng toàn bộ migration theo thứ tự bằng Supabase CLI; database đã có lịch sử chỉ chạy migration chưa áp dụng. Xem [CI/CD ứng dụng và database](docs/ci-cd-vi.md), và [checklist rollout](docs/release-review.md).
2. Sao chép .env.example thành .env.local, điền URL và publishable key từ Connect. Không dùng secret key.
3. Bật Email và Confirm email trong Authentication. Hiển thị mã {{ .Token }} trong các mẫu Confirm signup, Magic Link và Reset Password. Cấu hình SMTP để đăng ký/khôi phục cho người dùng thật; xem [Authentication](docs/phase4-auth.md).
4. Khởi động lại server. Đăng nhập bằng hai tài khoản ở hai trình duyệt. Tạo chuyến, tạo link trong Thành viên, mở link ở cửa sổ thứ hai và đăng nhập. Tải lại để nhận thay đổi mới. Link dùng được 7 ngày tới khi bị thay thế hoặc thu hồi.
5. Khi triển khai lên Vercel, thêm hai biến môi trường tương tự và cấu hình URL site trong Supabase. Link localhost chỉ dùng trên máy này.

## Kiến trúc
Next.js App Router, TypeScript, Tailwind. REST API `/api/trips` và các resource con chuyển phiên người dùng tới PostgreSQL RPC; API POST `/api/travel` vẫn hỗ trợ tương thích. PostgreSQL kiểm tra quyền thành viên, chủ chuyến và phiên bản tài liệu trước khi ghi. Realtime/polling làm mới dữ liệu; album dùng Supabase Storage private và checklist theo tài khoản. Bản thử nghiệm cho nhóm nhỏ, giới hạn 366 ngày, giờ Việt Nam, VND.

## Giai đoạn 2 — PostgreSQL quan hệ (staging)

Migration `002_legacy_payment_guard.sql` sửa guard lịch sử thanh toán của RPC cũ.
Migration `003_relational_shadow.sql` tạo schema quan hệ `vivu` và đồng bộ từ
`public.trips`, chưa cắt API cũ. Không áp dụng vào database production trước
khi backup và kiểm thử trên staging.

Xem [ERD, data dictionary, migration, cách chạy và kiểm thử](docs/phase2-database.md).
Các file seed, truy vấn và rollback riêng nằm trong `supabase/learning/`.

## Giai đoạn 3 — Tích hợp Supabase

Xem [setup, Supabase browser/server clients, type generation và kiểm thử](docs/phase3-supabase.md).
Giữ cả hai biến trong `.env.local` trống để dùng demo, hoặc cấu hình cả project URL
và publishable key của project staging. Không commit secret/session. REST CRUD và SSR authentication được triển khai trong các giai đoạn tiếp theo bên dưới.

## Giai đoạn 4 — Authentication

Xem [Email/password, đăng ký, khôi phục, OTP, Google OAuth, session và hướng dẫn kiểm thử](docs/phase4-auth.md).
Google chỉ hiện khi provider đã cấu hình và `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true`.

## Giai đoạn 5 — RESTful API

**Migration staging trước khi merge:** `004_rest_operations.sql` (sau 001–003).
Xem [API contracts và checklist kiểm thử](docs/phase5-rest.md).

## Giai đoạn 6 — Authorization

Áp dụng `005_authorization.sql` sau 004 trên staging trước khi merge.
Xem [quyền, kiểm thử bảo mật và rate limit](docs/phase6-authorization.md).

## Giai đoạn 7 — Realtime

Áp dụng `006_realtime.sql` sau 005 trên staging. Xem [kiến trúc, bảo mật và test hai trình duyệt](docs/phase7-realtime.md).

## Giai đoạn 8 — Kiểm thử

Xem [Playwright E2E, SQL test và kiểm tra giao diện](docs/phase8-testing.md).
`npm run test:db` dùng PGlite đã được pin trong lockfile; `npm run test:e2e` chạy app thật với database/OTP giả lập tại máy, không cần project Supabase thật.

## Pose Overlay & Album chuyến đi

Trong chuyến đi, mở Album → Mở camera Pose Overlay. Xem [tính năng, code và cách kiểm thử iOS/Android](docs/pose-overlay.md).
Cần áp dụng `007_pose_album.sql` sau 006 trên staging trước khi triển khai album live; camera/album demo không cần Supabase.

## Checklist hành lý cá nhân

Lịch trình → Chuẩn bị hành lý: gợi ý theo điểm đến, tiến độ, danh sách riêng tư đồng bộ tài khoản. Áp dụng `008_packing_checklist.sql` sau 007 trên staging cho live mode. [Hướng dẫn](docs/packing-checklist.md).

## Tổng hợp & xuất chuyến đi

Lịch trình → Tổng hợp & xuất: bản in/Lưu PDF, TXT offline, chia sẻ lịch và CSV chi phí (không cần migration). [Hướng dẫn](docs/trip-export.md).

## Trải nghiệm mobile

Thêm biểu tượng ViVu vào màn hình chính, safe-area, tìm kiếm tiếng Việt không dấu và lọc chi phí; [hướng dẫn](docs/mobile-polish.md). App vẫn cần mạng cho dữ liệu nhóm, không cache trang riêng tư offline.

## Kiểm tra bảo mật và review release

Áp dụng `009_integrity_hardening.sql` sau 008 trên staging để bảo vệ album trước policy rộng và giới hạn tổng VND an toàn. [Chi tiết](docs/integrity-hardening.md). Xem [thứ tự review/merge và checklist rollout](docs/release-review.md).

## Hoạt động và bảo vệ dữ liệu

Migration `010_activity_place_name.sql` bổ sung tên địa điểm riêng, giữ địa chỉ/link và dữ liệu JSON cũ; `011_trip_document_guard.sql` kiểm tra dữ liệu ghi mới qua RPC và tối ưu danh sách bằng index thành viên. Supabase CLI ghi migration và lịch sử trong cùng transaction. Trước release có migration, chạy audit chỉ đọc `supabase/learning/trip_document_preflight.sql` và kiểm tra staging/backup. Không tự sửa các dữ liệu cũ.

## Tối ưu đồng bộ

Refetch riêng chuyến đang mở, conditional GET/ETag và full list định kỳ để giảm payload. [Chi tiết](docs/sync-efficiency.md).

## Tối ưu JavaScript tải ban đầu

Lazy-load các màn hình và biểu mẫu nặng; giữ dashboard tải trước. [Đo và kiểm thử](docs/bundle-efficiency.md).

### Kiểm thử browser ở production mode

`npm run test:e2e:production` build và chạy browser test với Supabase giả lập tại localhost; output riêng `.next-e2e`. Không dùng dữ liệu Supabase thật, không deploy, không tạo CI/CD. [Checklist rollout](docs/release-review.md).
