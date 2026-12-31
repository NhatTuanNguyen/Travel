# Thiết lập quản trị ViVu an toàn

Khu vực quản trị dùng chính Supabase Auth hiện có. Migration 014 không tự tạo
người dùng, không cấp quyền cho một email mặc định và không có mật khẩu
hardcode. Người dùng thông thường không được trở thành Admin bằng cách cập
nhật hồ sơ, user metadata, URL hoặc token cũ.

## Tạo tài khoản Admin

1. Áp dụng migration 014 (và các migration tính năng tiếp theo nếu dùng bản
   phát hành chứa chúng) bằng quy trình CD đã có. Kiểm tra database backup và
   xác nhận rõ thay đổi database trước khi chạy CD. Không sửa file migration cũ.
2. Trong Supabase Dashboard dự án ViVu, vào **Authentication → Users**.
   Tạo một tài khoản email/password dành riêng cho quản trị hoặc đăng ký email mới
   qua ViVu và xác nhận email. Dùng mật khẩu dài, duy nhất, lưu trong trình quản
   lý mật khẩu. Không chia sẻ mật khẩu qua Git, chat, SQL hoặc biến
   `NEXT_PUBLIC_*`. Tài khoản đã thuộc đúng người quản trị mới được cấp quyền.
3. Sao chép **User UID** (UUID) từ màn hình Authentication. Vào **SQL Editor**,
   chạy câu kiểm tra với UUID thật của đúng tài khoản đã xác minh:

   ```sql
   SELECT id, email, email_confirmed_at
   FROM auth.users
   WHERE id = '<USER_UID>'::uuid;
   ```

   Chỉ tiếp tục nếu email và UID đúng, email đã được xác nhận. Đổi
   `<USER_UID>` thành UID đã kiểm tra; câu lệnh grant có thể chạy lại:

   ```sql
   INSERT INTO vivu.admin_users(user_id)
   SELECT id FROM auth.users
   WHERE id = '<USER_UID>'::uuid AND email_confirmed_at IS NOT NULL
   ON CONFLICT (user_id) DO NOTHING;

   SELECT user_id, granted_at FROM vivu.admin_users
   WHERE user_id = '<USER_UID>'::uuid;
   ```

   SQL Editor là quyền của người vận hành database. Không đưa thao tác grant
   này vào browser, RPC người dùng hoặc code chạy với publishable key.
4. Đăng nhập tài khoản đã cấp quyền ở ViVu và mở `/admin`. Kiểm tra mục
   Quản trị chỉ hiện với tài khoản này. Đăng nhập một tài khoản thường khác:
   `/admin` phải từ chối và API quản trị trả HTTP 403.
5. Nếu cần thu hồi vai trò, người vận hành đã xác nhận đúng UID chạy:

   ```sql
   DELETE FROM vivu.admin_users WHERE user_id = '<USER_UID>'::uuid;
   ```

   Chỉ thu hồi vai trò quản trị; tài khoản, chuyến đi và dữ liệu hiện có
   không bị xóa. API/RPC kiểm tra quyền hiện tại trên mỗi yêu cầu đặc quyền,
   không cần chờ token hết hạn. Không dùng tài khoản Admin để chia sẻ cùng nhiều
   người; nếu nghi ngờ rò rỉ, thu hồi quyền và xử lý phiên/mật khẩu qua Supabase.

## Quản trị có thể làm gì?

- Tổng quan: số tài khoản đã đăng ký, chuyến đi, tài khoản tham gia chuyến và
  số hồ sơ cần theo dõi. Mức sử dụng từng tính năng là số chuyến có dữ liệu,
  không phải số lượt thao tác hay theo dõi hành vi cá nhân.
- Người dùng và chuyến đi: tìm kiếm, phân trang, lọc trạng thái, đặt trạng thái
  rà soát nội bộ và ghi chú hỗ trợ ngắn. Đây không phải chức năng khóa tài
  khoản, thay đổi quyền thành viên, đọc nội dung riêng tư hoặc xóa chuyến.
  Quản trị không tự được cấp membership vào chuyến riêng; số liệu tổng hợp và
  thông tin metadata được giới hạn ở thông tin cần hỗ trợ.
- Cấu hình: bật/tắt nhận góp ý mới và khả năng xem/sao chép chuyến mẫu toàn hệ
  thống. Dữ liệu đã lưu và chuyến riêng đã tạo không bị xóa. Trang quản lý
  góp ý và mẫu vẫn truy cập được bởi Admin khi cờ tính năng tắt.
- YouTube: mở **Quản trị → YouTube**, dán URL video (kể cả Shorts, Live,
  youtu.be) hoặc ID 11 ký tự, rồi chọn **Xem video**. Trình phát nhúng
  tăng cường quyền riêng tư của YouTube, hỗ trợ toàn màn hình. ViVu không tải,
  lưu hay chuyển tiếp video; không cần API key hoặc migration. Nếu video
  đứng/đen, trình phát sẽ hiển thị trạng thái khi IFrame API khả dụng; chọn
  **Tiếp tục từ mốc** để tải lại tại thời điểm gần nhất. Có thể nhập phút:giây
  thủ công nếu API theo dõi không tải được. Nếu video không cho phép nhúng
  hoặc mạng chặn luồng phát, ViVu không thể bảo đảm phát thành công.
- Chuyến đi mẫu và Góp ý có mục quản lý nội dung riêng. Nhật ký quản trị đã
  ngừng từ migration 017; dữ liệu lịch sử cũ không bị xóa, chỉ người vận hành
  database có quyền mới có thể xem.

Khi xử lý dữ liệu người dùng, chỉ ghi chú phục vụ hỗ trợ. Không nhập bí mật
hoặc dữ liệu cá nhân không cần thiết; không chụp hoặc chia sẻ danh sách email
quản trị ra ngoài phạm vi vận hành.

## Cơ chế bảo mật

- Role nằm trong bảng nội bộ `vivu.admin_users`, không đọc bằng anon key
  hoặc authenticated role, không dựa vào `user_metadata`.
- UI được server gate qua Auth getUser và role hiện tại. API quản trị chỉ nhận
  Bearer hợp lệ, kiểm tra qua Auth. Mọi RPC đặc quyền kiểm tra
  `require_vivu_admin` ngay trong SQL, kể cả gọi PostgREST trực tiếp. Endpoint
  phiên quản trị kiểm tra `is_vivu_admin` riêng; không query role trùng với RPC.
- Một layout SPA giữ trạng thái tối đa bảy mục đã mở trong bộ nhớ của phiên.
  Có nút làm mới dữ liệu từng mục; sau khi sửa rà soát, tổng quan sẽ cập nhật
  khi quay lại. Đổi tài khoản, đăng xuất hoặc phản hồi 401/403 xóa dữ liệu
  cached; role được kiểm tra định kỳ mỗi phút khi tab hiển thị.
- Bảng quản trị có RLS, không có truy cập bảng trực tiếp cho các role trình
  duyệt. RPC dùng security definer với search_path rỗng, giới hạn thao tác,
  validation, phân trang, kiểm tra phiên bản khi cập nhật. Phản hồi API là
  private/no-store và không đưa chi tiết lỗi SQL vào browser.
- Không cần Supabase service-role key mới, không cần thêm mật khẩu/role vào
  biến môi trường hoặc mã nguồn. RLS hiện có của chuyến đi và Storage album
  vẫn giữ nguyên.
