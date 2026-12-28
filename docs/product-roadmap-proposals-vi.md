# ViVu — Đề xuất tính năng tiếp theo (chờ duyệt)

Tài liệu này là **plan**, chưa thay đổi chức năng đang dùng. Ưu tiên giải quyết nhu cầu đi du lịch thật, hạn chế chi phí hạ tầng và tránh biến ViVu thành một app nhiều menu khó dùng. Các bản phác thảo mobile cho hai đề xuất đầu (nội dung minh họa, không phải giao diện đã triển khai):

![Bản phác thảo trợ lý lịch trình và bộ lịch offline](design-proposals/offline-and-itinerary.webp)

## 1. P1 — Lịch trình có thể dùng offline (đề xuất triển khai trước)

**Vấn đề:** khi tới địa điểm xa, trong sân bay, hoặc không có mạng, người dùng cần xem lịch trình và địa chỉ mà không phải đăng nhập/đợi server.

**UX đề xuất:** từ Lịch trình → Tổng hợp & xuất, thêm hành động `Lưu lịch để xem offline`. Hộp thoại cho chọn lịch, tên địa điểm/địa chỉ và ghi chú tùy chọn. Hiện thông báo `Đã lưu trên thiết bị · cập nhật lúc ...`; có hành động cập nhật và xóa bản offline. Khi không có mạng, hiển thị ribbon `Đang xem bản đã tải · chỉ đọc`, không giả vờ đã đồng bộ. Giữ nguyên navigation mobile.

**Triển khai theo lát cắt:**

1. Tạo bản HTML/TXT/PDF dễ đọc trên điện thoại từ cùng view-model xuất đang có. HTML tự chứa CSS, escaped text, không gọi tài nguyên ngoài, không lưu session/token. Bản offline do người dùng download có thể còn trong thư mục Downloads sau logout; thông báo rõ và có quyền lựa chọn nội dung.
2. Nếu lát cắt 1 hữu ích, đề xuất PWA opt-in: IndexedDB chứa snapshot đã chọn, version và thời điểm lưu. Không cache response API/auth trong service worker; chỉ cache app shell và static assets. Ràng buộc account/trip, không trộn với demo/localStorage; xóa snapshot trong app khi logout hoặc người dùng xóa. Khi không xác nhận được quyền vì mất mạng, luôn ghi rõ snapshot cũ; cân nhắc TTL/khóa thiết bị trước khi mở rộng dữ liệu nhạy cảm.
3. Chưa cho chỉnh sửa offline trong MVP. Sync writes, giải quyết conflict và nhiều phiên đăng nhập là thay đổi kiến trúc lớn, cần plan riêng.

**Acceptance:** mở snapshot khi mất mạng; xem thông tin của đúng chuyến đi; chỉ chứa field người dùng chọn; xóa/cập nhật tự nhiên; không cache session/token, ảnh, chi phí, thành viên hay link mời; hiển thị ngày phiên dữ liệu. Test browser offline và iOS/Android; đánh giá quota IndexedDB, logout/account switch, version cũ, chuyến bị xóa hoặc thu hồi quyền khi online lại.

**Rủi ro:** file người dùng chủ động tải về không thể bị app thu hồi; snapshot trên thiết bị mất mạng có thể chứa dữ liệu trước lúc bị rút quyền. Mặc định tối thiểu hóa dữ liệu, rõ UX, có thể chọn chỉ gồm ngày/giờ/tên địa điểm/địa chỉ.

## 2. P1 — Trợ lý sắp xếp lịch trình, có kiểm chứng

**Vấn đề:** người dùng đã có danh sách nơi muốn đi nhưng không chắc cách phân bổ thời gian, di chuyển và nghỉ ngơi.

**UX đề xuất:** nút `Gợi ý sắp lịch` trong Lịch trình, không tự tạo tab AI riêng. Người dùng chọn ngày, nhịp độ, khung giờ và danh sách hoạt động. Preview dạng timeline, đánh dấu `Giữ nguyên`, `Đề xuất đổi giờ`, `Chưa xác minh`; có Undo/huỷ bản nháp. Chỉ ghi vào DB khi nhấn `Áp dụng` và server xác nhận phiên bản chuyến còn đúng.

**Triển khai:**

1. Bắt đầu bằng thuật toán deterministic (ưu tiên hoạt động cố định giờ, không đè nhau, chèn thời gian nghỉ). Không cần LLM ở lát cắt đầu, có thể kiểm thử bằng dữ liệu cụ thể và chi phí thấp.
2. Nếu người dùng duyệt LLM: server-only endpoint có auth/quyền thành viên, rate limit, quota/account, cache key gồm version của trip + lựa chọn + model version, timeout; nằm sau feature flag. Không đưa secret vào `NEXT_PUBLIC_*` và không lưu toàn bộ prompt chứa dữ liệu riêng tư trong log.
3. Chỉ gửi dữ liệu cần thiết đã chọn; input activity ID + tên/địa chỉ + ngày giờ. Structured output dùng schema (IDs tồn tại, thứ tự không trùng, ngày/giờ hợp lệ; không tự sinh venue giá/giờ mở cửa). Output không hợp lệ thì không ghi. Những dữ liệu external như giờ mở, giờ chạy tàu, chi phí, quãng đường cần nguồn API được cấp phép và ghi thời gian; nếu không có nguồn, hiển thị giả định chưa xác minh.
4. Tạo bản preview diff; áp dụng sau xác nhận và kiểm tra trip version. Với quy trình REST hiện chỉ hỗ trợ một thay đổi mỗi mutation, cần chọn giao thức áp dụng nhiều thay đổi **atomic** hoặc áp dụng từng đề xuất rõ ràng trong MVP. Đề xuất riêng khi cần transaction/batch; không lách optimistic concurrency.

**Acceptance:** prompt injection trong tên/ghi chú không bị coi là instruction; AI không trả về ID giả, hoạt động ngoài ngày hoặc tự sửa tiền/thành viên; model chậm/lỗi/rate limit vẫn dùng lịch trình bình thường; người dùng thấy rõ dữ liệu nào chưa xác minh; không ghi khi người dùng chưa duyệt; version conflict xử lý an toàn. Dùng fixture vàng (lịch cố định, deadline, chồng giờ, nhiều nơi cùng tên), đo valid-output rate và request/cost thật trên staging trước bật production.

**Chi phí:** chưa có đủ thông tin chọn model/provider. Chỉ bật model khi đã thống nhất ngân sách, giới hạn request/ngày, kích thước nội dung, cache và cách tắt khẩn; không dựa vào một lời hứa "AI luôn đúng". Phân tích lịch trình deterministic không có phí inference.

## 3. P2 — Bình chọn hoạt động trong nhóm

**UX:** trong Thành viên/Lịch trình, một thẻ đề xuất theo ngày; bạn bè chọn các phương án; hiển thị kết quả nhưng lịch chỉ đổi khi người có quyền chốt. Không thừa tab mới khi nhóm không dùng.

**Plan:** mô hình `poll`, `option`, `vote` với unique (poll, member) hoặc theo loại vote thống nhất; RLS active trip member, quyền tạo/đóng vote rõ, Realtime chỉ signal version. Kiểm thử vote trùng, member bị gỡ, poll đóng, owner chốt sau version conflict. Migration additive và staging review trước release.

## 4. P2 — Quét hóa đơn (OCR) tạo bản nháp chi phí

**UX:** trong form Ghi khoản chi, thêm `Quét hóa đơn`; chụp/chọn ảnh, đọc số tiền/ngày/danh mục, tô sáng field không chắc. Người dùng luôn sửa/confirm người trả và người chia.

**Plan:** đánh giá client-side OCR trước để giảm phí và tránh upload ảnh; nếu cần server OCR, đặt giới hạn file/mimetype/kích thước, quota và thời hạn lưu ảnh. Không mặc định lưu ảnh hóa đơn vào album chia sẻ. Kiểm tra đơn vị tiền tệ, dấu phân cách, tổng cuối so với subtotal, duplicate và amount safe-integer. OCR output chỉ là bản nháp, không tự tạo expense/payment.

## Thứ tự khuyên dùng

1. ViVu hiện tại ổn định trên thiết bị thật và production (email password, data migration, camera, quyền).
2. Offline export/read-only snapshot (hãy duyệt phạm vi dữ liệu offline trước).
3. Lịch trình deterministic + preview; xem xét LLM nếu thật sự giúp tốt hơn.
4. Voting và OCR tùy feedback của người dùng nhóm/chi phí.

Nếu duyệt một đề xuất, bước kế tiếp là review UX, xác định acceptance và chỉ mở PR riêng nhắm `main`; không phụ thuộc stacked PR hoặc deploy tự động.
