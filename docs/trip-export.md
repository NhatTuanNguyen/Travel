# ViVu — Tổng hợp & xuất chuyến đi

Từ Lịch trình, chọn **Tổng hợp & xuất**. Đây là tính năng client-side, không cần migration hoặc thay đổi hosted service.

- Bản lịch trình theo ngày, giờ; tải TXT để đọc offline, sao chép vào clipboard hoặc chia sẻ qua Web Share API (nếu trình duyệt hỗ trợ).
- In/Lưu PDF dùng hộp thoại in của trình duyệt, không cần thư viện PDF hoặc dịch vụ ngoài. Chọn Lưu PDF trong cửa sổ in trên thiết bị.
- Lịch chia sẻ mặc định không bao gồm chi phí, công nợ hay tên người trả tiền. Người dùng có thể bật tùy chọn **Kèm chi phí và công nợ trong bản in/PDF** một cách chủ động.
- CSV chi phí là thao tác riêng, gồm số tiền VND, danh mục, ngày, người trả và người chia, người ghi. Dùng BOM UTF-8 cho dấu tiếng Việt, escape theo RFC4180, thêm apostrophe cho chuỗi có thể bị Excel hiểu là công thức. Không mở/gửi file tự động cho người khác.
- Tên file được chuẩn hóa, không chứa dấu phân cách đường dẫn hoặc ký tự nguy hiểm.

Các đoạn tính toán dùng Trip hiện tại do API xác minh quyền; không copy dữ liệu từ trip khác, không tải thêm secret. Không lưu thông tin chi phí ở nơi công cộng. Người dùng tự chọn nơi chia sẻ.

## Test

Unit tests kiểm tra sắp xếp ngày/giờ, không sửa dữ liệu trip, lịch text không chứa chi phí, CSV escape và filename. Browser E2E kiểm tra mở trang tổng hợp, tải TXT và tùy chọn hiển thị chi phí. Test tay print/PDF và native Share Sheet trên điện thoại.
