# Góp ý cho ViVu

## Người dùng

Sau khi đăng nhập, mở mục **Góp ý** ở trang chuyến đi hoặc trong menu tài khoản. Chọn một loại (Báo lỗi, Đề xuất tính năng, Trải nghiệm sử dụng), nhập tiêu đề (4–120 ký tự) và nội dung (10–2.000 ký tự). Bấm **Gửi góp ý**; mục vừa gửi xuất hiện trong **Góp ý của bạn**.

Trạng thái xử lý: **Mới → Đang xem xét → Đang xử lý → Đã hoàn thành**. Bấm **Tải lại** để kiểm tra cập nhật. Người dùng chỉ được xem góp ý của chính tài khoản đang đăng nhập.

Không gửi mã OTP, mật khẩu, thông tin tài chính hay dữ liệu cá nhân của người khác. ViVu giới hạn tối đa 5 góp ý trong một giờ và 20 trong 24 giờ để hạn chế spam. Nếu kết nối gián đoạn, giữ nguyên nội dung và bấm gửi lại trên cùng màn hình; cùng mã yêu cầu không tạo thêm bản ghi.

## Admin

Đăng nhập bằng tài khoản đã được cấp quyền Admin và mở **Quản lý góp ý** trong giao diện quản trị. Có thể tìm theo tiêu đề, nội dung hoặc ID người gửi, lọc theo loại/trạng thái và xem theo trang. Chọn trạng thái rồi bấm **Lưu trạng thái**; người gửi thấy kết quả sau khi tải lại. Không cần cấp vai trò quản trị Supabase hoặc sử dụng service-role key cho ứng dụng.

Admin có thể tạm ngừng nhận góp ý trong cấu hình hệ thống. Khi tắt, người dùng vẫn xem lịch sử đã gửi; admin vẫn xử lý được phản hồi cũ.

Dữ liệu chỉ lưu nội dung do người dùng chủ động gửi, loại, trạng thái và ID tài khoản nội bộ; không thu thập tự động nội dung chuyến đi, IP, thiết bị hoặc cookie. Khi xóa tài khoản khỏi Auth, góp ý của tài khoản đó cũng bị xóa.

## Kiểm thử

- User A gửi phản hồi; User B không đọc được, kể cả gọi API/RPC trực tiếp.
- User thường và khách chưa đăng nhập bị từ chối truy cập API quản trị.
- Kiểm tra điều kiện độ dài, gửi lại cùng mã yêu cầu, giới hạn tần suất, tìm kiếm literal và giao diện 375px.
- Admin tìm theo tiêu đề, loại, trạng thái; cập nhật từng trạng thái rồi xác nhận User A thấy kết quả.
- Tắt nhận góp ý: chặn phản hồi mới nhưng không ẩn lịch sử hoặc làm mất dữ liệu.
