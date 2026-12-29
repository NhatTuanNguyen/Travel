# ViVu — Pose Overlay & Album

Camera hỗ trợ người dùng căn dáng để chụp ảnh khi đi du lịch. Màn hình Album nằm trong từng chuyến; chọn **Mở camera Pose Overlay**. Tính năng chạy tại `/trips/:id/pose` và `/trips/:id/album`, không có API key camera hay AI bên ngoài.

## Tính năng

- **Camera:** chỉ xin quyền khi bấm Bật camera, ưu tiên camera sau, không xin microphone. Ưu tiên độ phân giải 4K, thử mức tối đa được thiết bị công bố qua getCapabilities/applyConstraints; nếu không hỗ trợ, dùng mức trình duyệt thương lượng. Hiển thị kích thước file ảnh đầu ra, camera trước có preview phản chiếu và ảnh xuất khớp preview. Có lỗi rõ khi từ chối, không có camera hoặc web không HTTPS.
- **Dáng mẫu:** thư viện 8 ảnh chụp thật phong cách Hàn Quốc (6 dáng một người, 2 dáng cặp đôi tại cafe, biển và đường phố), tất cả là ảnh dọc 3:4 (810 × 1080 px), tự gợi ý một ảnh thật theo điểm đến và có thể chọn bất kỳ ảnh. [Nguồn và giấy phép ảnh](pose-photo-credits.md). Chọn ảnh mẫu từ điện thoại; chỉ dùng object URL local, **không upload ảnh mẫu**. Lớp phủ tự phủ kín khung hình camera theo tỷ lệ thực tế, không kéo giãn; thu nhỏ để xem toàn bộ ảnh mẫu. Dùng opacity 10–90% (mặc định 40%), một ngón kéo, hai ngón pinch/rotate, khóa, lật, ẩn/hiện, zoom/xoay bằng nút và reset. Pointer events cập nhật transform theo animation frame; bàn phím dùng mũi tên và +/-.
- **Tập trung/lưới:** thu gọn công cụ để khung camera chiếm vùng viewport an toàn; vẫn truy cập chụp/hẹn giờ, đổi camera, lưới, đóng camera. Chế độ ngang dùng thanh công cụ bên cạnh; giữ khung chuẩn ảnh iPhone 3:4 dọc hoặc 4:3 ngang; nếu video nguồn có tỷ lệ khác, cắt giữa khung để vừa tỷ lệ này, không kéo giãn. Lưới 3 × 3 chỉ là lớp CSS bên trong khung video; không xuất hiện trong preview/file. Thoát tập trung bằng nút hoặc Escape, không khởi động lại stream. Đây là chế độ toàn viewport của web, không yêu cầu Fullscreen API.
- **Chụp:** hẹn giờ tắt/3/5/10 giây, countdown thực theo thời gian đơn điệu, có thể hủy. Canvas chỉ draw video frame, không draw DOM overlay. JPEG quality 0.95 hoặc PNG lossless; cắt chính giữa video theo đúng khung đang xem (3:4 dọc hoặc 4:3 ngang), tối đa 16 megapixel, không phóng to ảnh nguồn, để giảm rủi ro bộ nhớ Safari. Ảnh đã chụp giữ nguyên tỷ lệ/kích thước khi xoay máy trong màn hình xem trước. Preview và tải ảnh về, hoặc chia sẻ qua Web Share API nếu support.
- **Album:** chỉ lưu khi bấm Lưu album. Live: Supabase Storage bucket riêng tư, thành viên đang tham gia mới đọc/ghi ảnh; demo: IndexedDB trên thiết bị. Album có phân trang, lazy loading, ảnh thumbnail do trình duyệt thu nhỏ tuần tự; ảnh gốc chỉ tải khi mở preview/download, không giữ toàn bộ ảnh 4K trong RAM. Có tải ảnh gốc, chia sẻ, xóa ảnh do mình tải hoặc bởi chủ chuyến.
- **Mobile:** full-screen 100dvh, safe-area, khóa cuộn body, touch-action none tại khung căn dáng, controls cuộn riêng. Tắt camera khi chuyển camera, chụp xong, đóng trang hoặc tab bị ẩn; request trả về sau khi đóng sẽ dừng stream luôn.

## Cấu trúc code

| File | Trách nhiệm |
|---|---|
| app/hooks/useCamera.ts | Permission, negotiation, video lifecycle |
| app/lib/pose/camera.ts | Camera constraints + clean Canvas encoder |
| app/lib/pose/pose-math.ts | Drag/pinch/rotate, aspect, timer, max canvas |
| app/components/pose/PoseStage.tsx | Pointer events + rAF CSS transforms + lưới khung video |
| app/components/pose/PoseCamera.module.css | Layout tập trung, responsive và lưới 3 × 3 |
| app/screens/PoseCamera.tsx | Camera UI, timer, preview/download/share/save |
| app/lib/pose/album.ts | Private Storage, local IndexedDB, thumbnail |
| app/screens/Album.tsx | Gallery, preview, tải thêm, xóa |
| public/poses/photos | 8 ảnh thật WebP dọc 810 × 1080 và ảnh thu nhỏ 156 × 208, tỷ lệ 3:4 |

## Setup Supabase

1. Áp dụng `007_pose_album.sql` **sau** 001–006 tại staging, trước khi merge/deploy PR. Migration tạo `vivu-trip-photos` private bucket giới hạn JPEG/PNG và **25 MB/ảnh**, RLS cho các đường dẫn `trip_uuid/uploader_uuid_photo_uuid.jpg|png`. Không cần đưa thêm secret vào Vercel.
2. Kiểm tra Storage dashboard bucket không được public và không có policy quá rộng cho toàn bộ buckets. Policy cho phép member đọc/upload đúng đường dẫn của chính mình, người upload hoặc owner đang tham gia xóa. Không có UPDATE/upsert; không phát hành public/signed URL cho ảnh riêng, download dùng phiên đăng nhập.
3. Nếu muốn xóa chuyến có ảnh, xóa ảnh từ Album trước; database chặn delete khi còn file để không tạo file mồ côi. Không xóa trực tiếp bảng storage.objects qua SQL. Việc lưu trữ vật lý dùng Storage API.
4. Vercel HTTPS/localhost hỗ trợ getUserMedia; truy cập địa chỉ LAN HTTP từ điện thoại không đủ secure context.

## Cách test

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run test:db
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
# Sau khi build ở demo mode (hai biến Supabase rỗng):
npm.cmd run test:pose:demo
```

Browser fixture dùng video camera giả lập, cảm ứng Chromium qua CDP, Storage adapter và PostgreSQL thật qua PGlite, không dùng camera thật/tài khoản thật. Unit test covers gesture math/capture dimensions/countdown; SQL tests validate private album, unauthorized upload/read, owner/member deletion, guard khi còn ảnh.

### Test tay trên điện thoại (chưa xác nhận thiết bị thật)

- iOS Safari và Chrome Android: mở Vercel HTTPS, từ chối quyền rồi cho phép lại trong browser settings.
- Mở camera sau, chuyển trước/sau, xác nhận track cũ tắt; xoay màn hình; kéo/pinch/rotate, khóa và flip/opacity. Bật/tắt tập trung và lưới ở cả ngang/dọc; xác nhận nút chụp/hẹn giờ/đóng luôn dùng được, các công cụ không đổi giá trị khi trở về; ảnh không có nét lưới.
- Chọn ảnh từ Photos (JPEG, PNG/WebP hoặc định dạng trình duyệt đọc được); thử ảnh lớn và tệp không đọc được. Dáng mẫu chỉ local.
- Hẹn giờ 3/5/10 giây, hủy, chụp JPEG/PNG. Ảnh phải không có nét/dáng lớp phủ. Front selfie phản chiếu giống preview.
- Tải ảnh về hoặc mở Share Sheet và chọn **Save Image/Lưu hình ảnh** nếu hệ điều hành hỗ trợ. Trình duyệt không được phép tự ghi trực tiếp vào thư viện ảnh mà không có thao tác người dùng.
- Bấm Lưu album và mở từ thành viên thứ hai; outsider không tải được; khi bị gỡ khỏi chuyến, ảnh không còn được cấp quyền truy cập. Rời camera phải dừng camera indicator. Đóng tab khi permission đang chờ rồi cho phép: stream trả về phải được dừng.

Tham chiếu: [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [Web Share](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control).

Không tự chạy migration hosted, không triển khai, không thay đổi CI/CD.
