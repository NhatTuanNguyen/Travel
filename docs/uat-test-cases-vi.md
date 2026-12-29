# ViVu — Bộ test case UAT thủ công (tiếng Việt)

> Bản giao diện từ PR #19. UAT (User Acceptance Testing) là kiểm tra ứng dụng qua thao tác của người dùng, không yêu cầu biết code. Các case dưới đây hướng dẫn **thao tác và kết quả mong đợi**, chưa phải báo cáo đã chạy thành công trên môi trường thật.

- Hướng dẫn dành cho người dùng: [Hướng dẫn sử dụng ViVu](user-guide-vi.md).
- Ưu tiên **P0**: lỗi chặn đăng nhập, mất dữ liệu, sai quyền, sai số tiền. **P1**: chức năng chính. **P2**: tương thích/tính năng tùy trình duyệt.
- Khi kiểm thử, đánh dấu từng dòng **PASS / FAIL / BLOCKED / N/A**. Chỉ PASS sau khi thực sự quan sát kết quả. BLOCKED nếu thiếu cấu hình/tài khoản; N/A nếu tính năng không hỗ trợ trên thiết bị đang thử.

## Chuẩn bị an toàn

1. Mở URL ViVu đã deploy qua HTTPS trên một môi trường thử nghiệm nếu có. Nếu dùng website đang hoạt động, chỉ tạo chuyến thử nghiệm, tuyệt đối không xóa/chỉnh các chuyến hoặc ảnh thật.
2. Chuẩn bị 3 tài khoản thử riêng: **A (Lan, chủ chuyến)**, **B (Minh, thành viên)**, **C (An, người chưa tham gia)**. Dùng 3 browser profile hoặc cửa sổ thường/ẩn danh riêng biệt; không dùng cùng cookie cho nhiều tài khoản.
3. Chuẩn bị một iPhone Safari và một Android Chrome nếu có; desktop Chrome/Edge để kiểm tra kéo thả và in PDF. Cho phép camera đúng trang HTTPS. Dùng ảnh mẫu không nhạy cảm.
4. A tạo chuyến **UAT Đà Lạt** từ hôm nay (ngày Việt Nam) đến 2 ngày sau, ngân sách 2.000.000₫. Dùng dữ liệu thử trong các case. Không chuyển khoản thật; case thanh toán chỉ ghi nhận trên chuyến thử.
5. Thực hiện theo nhóm thứ tự: đăng nhập → trang chủ → mời thành viên → lịch trình → chi phí → ảnh → checklist → xuất → đồng bộ/quyền → xóa thử. Không xóa UAT Đà Lạt trước khi hoàn thành các nhóm phụ thuộc.

### Khi gặp lỗi

Ghi ID case, URL (không ghi token mời/OTP), tài khoản A/B/C, thiết bị và phiên bản app/browser, thời gian, bước gặp lỗi, kết quả thực tế, ảnh chụp màn hình đã che dữ liệu riêng tư. Chụp bằng screenshot hoặc video, không gửi mật khẩu, OTP, token, secret key hay ảnh thật không cần thiết.

## 1. Authentication & tài khoản

| ID / Ưu tiên | Test case | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- |
| TC-01 P0 | Đăng nhập OTP | Mở ViVu chưa đăng nhập; nhập email A → Gửi mã đăng nhập → nhập mã thật → Đăng nhập | Vào trang chủ đúng tài khoản A; tải lại trang vẫn giữ phiên đăng nhập |
| TC-02 P0 | OTP không hợp lệ | Trong phiên gửi mã thử, nhập mã sai hoặc mã đã hết hạn | Không vào app; thông báo lỗi rõ; có thể nhập mã đúng/yêu cầu mã mới |
| TC-03 P1 | Gửi lại và đổi email | Sau khi gửi mã, kiểm tra đếm ngược; chọn Đổi email rồi nhập địa chỉ đúng, gửi khi hết cooldown | Không gửi lại trong thời gian chờ; email mới đúng; không phải spam dịch vụ email |
| TC-04 P0 | Đăng nhập Google | Bấm Tiếp tục với Google, chọn A (chỉ nếu đã bật provider) | Trở về ViVu với đúng tài khoản; nếu nút không có, ghi N/A/BLOCKED; không lộ secret |
| TC-05 P1 | Menu tài khoản và hồ sơ | Bấm avatar mobile/tài khoản desktop → Hồ sơ; đổi tên hiển thị và emoji avatar → Lưu hồ sơ; tải lại | Header mobile gọn; menu chứa Hồ sơ/Cài đặt/Đăng xuất; thông báo lưu; tên/avatar mới giữ nguyên; không tự đổi tên lịch sử chuyến cũ |
| TC-06 P0 | Đăng xuất và bảo vệ trang | Avatar → Đăng xuất; thử mở lại URL chuyến trực tiếp, rồi đăng nhập lại | Chuyển về login, không lộ nội dung cũ khi chưa đăng nhập, đăng nhập đúng tài khoản mới mở được dữ liệu có quyền |
| TC-07 P0 | Tách dữ liệu giữa tài khoản | Đăng nhập B/C ở browser riêng, so sánh trang chủ, thử URL chuyến A chưa mời | Không thấy chuyến riêng của A trước khi được tham gia; không lẫn hồ sơ/dữ liệu |
| TC-07a P0 | Đăng ký và xác nhận email | Dùng email thử D chưa có tài khoản → Tạo tài khoản → nhập hai mật khẩu khác nhau; sửa cho khớp → Đăng ký; thử vào Hồ sơ trước xác nhận; nhập mã nhận được | Không gửi đăng ký khi mật khẩu khác nhau; trước xác nhận không truy cập trang riêng; sau mã đúng, đăng nhập và hiển thị hồ sơ D |
| TC-07b P0 | Đăng nhập mật khẩu | Đăng xuất D, thử mật khẩu sai rồi đúng; tải lại trang | Mật khẩu sai không tạo phiên; mật khẩu đúng đăng nhập D, làm mới trang giữ phiên |
| TC-07c P0 | Bảo vệ thông tin tài khoản | Thử đăng ký email A đã xác nhận và email thử chưa đăng ký bằng hai phiên riêng; thử quên mật khẩu với A và email chưa đăng ký | Thông báo xác nhận/gửi mã chung, không cho biết email đã tồn tại; không tạo bản sao tài khoản A |
| TC-07d P0 | Đặt lại mật khẩu | D đăng xuất rồi chọn Quên mật khẩu → xác nhận mã thật → nhập/lưu mật khẩu mới; đăng xuất, thử mật khẩu cũ rồi mới | Mã đúng mở trang đặt mật khẩu; mật khẩu cũ không đăng nhập, mật khẩu mới đăng nhập được; tài khoản/trips giữ nguyên |
| TC-07e P0 | Đường dẫn khôi phục và lời mời | Khi chưa đăng nhập, thử mở /reset-password; mở lời mời thử và đăng nhập bằng mật khẩu hoặc xác nhận tài khoản mới | Trang đổi mật khẩu yêu cầu phiên hợp lệ; sau đăng nhập quay lại đúng lời mời, không chuyển ra URL lạ |

## 2. Trang chủ và quản lý chuyến đi

| ID / Ưu tiên | Test case | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- |
| TC-08 P0 | Tạo chuyến mới | A → Tạo chuyến đi → nhập UAT Đà Lạt, ngày đi hôm nay, ngày về +2, ngân sách 2.000.000, ảnh bìa tự chọn → Lưu | Chuyến được tạo, mở Lịch trình, A là chủ chuyến; về trang chủ và tải lại vẫn có |
| TC-09 P1 | Trường không hợp lệ | Mở form tạo: để trống tên/điểm đến, ngày về trước ngày đi, ngân sách âm, chuyến dài quá 366 ngày; thử lưu từng trường hợp | Không tạo chuyến sai; thông báo/validation rõ; dữ liệu cũ không thay đổi |
| TC-10 P1 | Phân nhóm trạng thái | Tạo hai chuyến thử riêng: một ở tương lai, một đã kết thúc; về trang chủ | Đang diễn ra/Sắp tới/Đã kết thúc đúng theo ngày Việt Nam; chuyến nổi bật không bị lặp thành thẻ thứ hai |
| TC-11 P1 | Tìm kiếm và lọc | Gõ “da lat” hoặc tên chuyến; chọn từng bộ lọc trạng thái; thử từ khóa không khớp rồi xóa lọc | Tìm kiếm không dấu có kết quả phù hợp; không khớp thì trạng thái rỗng; xóa lọc trả về danh sách |
| TC-12 P1 | Bookmark | Bấm bookmark của UAT Đà Lạt; chọn Đã lưu; tải lại; bỏ lưu | Chuyến xuất hiện khi lọc Đã lưu; giữ trên trình duyệt đó; bỏ lưu thì không còn trong bộ lọc |
| TC-13 P1 | Điều hướng theo chuyến | Trang chủ → Xem chuyến đi → bấm 5 tab; bấm Tất cả chuyến đi hoặc logo ViVu | Trang chủ không có tab chuyến chưa chọn; trong chuyến có 5 tab đúng chuyến; URL, nút Back/Forward và mở link trực tiếp hoạt động |
| TC-14 P0 | Sửa cài đặt chuyến | A → Thành viên → Cài đặt chuyến; sửa tên, ảnh bìa/ngân sách hợp lệ; lưu; vào lại chuyến | Dữ liệu cập nhật. Sau TC-15, B không có thao tác cài đặt chuyến. Thay đổi ngày khiến hoạt động nằm ngoài phạm vi không được lưu sai |

## 3. Lời mời, thành viên và quyền

| ID / Ưu tiên | Test case | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- |
| TC-15 P0 | Mời người dùng qua link | A → Thành viên → Mời bạn → Tạo link mời → Sao chép link; B mở link khi đã đăng nhập → Tham gia | B vào đúng UAT Đà Lạt, xuất hiện trong danh sách; A vẫn là chủ chuyến |
| TC-16 P1 | Mời QR và đăng nhập từ link | A mở QR lời mời thử; dùng B trong phiên chưa đăng nhập hoặc C thử quét/mở link; đăng nhập | Trở lại trang lời mời đúng chuyến; chỉ tham gia khi chọn Tham gia. Không gửi QR thật công khai |
| TC-17 P0 | Link cũ/thu hồi | A tạo link mới; mở link cũ bằng C chưa tham gia. Sau đó thu hồi link mới và kiểm tra bằng C | Link cũ và link đã thu hồi không thêm được C; các thành viên hiện có vẫn giữ quyền |
| TC-18 P1 | Link hết hạn | Dùng một link thử đã quá 7 ngày nếu có; không chỉnh dữ liệu production chỉ để tạo case | Không tham gia từ link hết hạn; nhờ chủ chuyến phát hành link mới. Ghi N/A nếu chưa có link hết hạn |
| TC-19 P0 | Quyền thành viên/ngoài chuyến | B vào Thành viên; C chưa tham gia mở URL lịch trình/chi phí/album A | B thấy vai trò Thành viên, không có Mời bạn/Gỡ người/Cài đặt chuyến/Xóa chuyến. C không đọc được nội dung riêng |
| TC-20 P1 | Rời chuyến và tham gia lại | Trên một chuyến thử riêng, B chọn Rời chuyến đi, xác nhận; mở lại URL; nếu link còn hợp lệ thử tham gia lại | B mất quyền khi rời; lịch sử chi phí giữ lại; có thể tham gia lại bằng link hợp lệ. A không có nút rời với vai trò chủ chuyến |
| TC-21 P0 | Gỡ thành viên | **Thực hiện cuối cùng cho UAT Đà Lạt**. A Gỡ B, xác nhận; B mở lại URL cũ/chờ đồng bộ | B không còn truy cập được; link mời cũ bị thu hồi; lịch sử khoản chi/công nợ có liên quan được giữ |
| TC-22 P0 | Chủ chuyến xóa chuyến | Dùng chuyến thử riêng không có dữ liệu thật; thử đóng/hủy xác nhận, sau đó chọn Xóa chuyến đi và xác nhận | Hủy không xóa; xác nhận xóa làm chuyến biến mất khỏi danh sách và thành viên mất quyền. Không xóa UAT đang dùng trước khi kết thúc |

## 4. Hôm nay và lịch trình

| ID / Ưu tiên | Test case | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- |
| TC-23 P1 | Thêm hoạt động | UAT Đà Lạt → Lịch trình → chọn ngày 1 → Thêm hoạt động. Nhập “Cà phê sáng”, giờ 08:00, tên địa điểm “Túi Mơ To”, địa chỉ “31 Sào Nam”, ghi chú → Lưu | Hoạt động xuất hiện đúng ngày/giờ, tên địa điểm, địa chỉ và ghi chú giữ nguyên sau tải lại |
| TC-24 P1 | Các ngày và sắp xếp | Thêm hoạt động 16:00, một hoạt động không có giờ và một hoạt động ngày 2; đổi ngày trên thẻ ngày | Hiện đúng hoạt động của ngày được chọn, sắp theo giờ, mục chưa chốt giờ vẫn hiện |
| TC-25 P1 | Hôm nay và hoạt động tiếp theo | Tạo một hoạt động có giờ sau hiện tại ngày hôm nay nếu còn thời gian; vào Hôm nay; thử chuyến tương lai/đã kết thúc | Hoạt động tiếp theo phù hợp, timeline ngày hiện tại, thông báo khi chuyến chưa bắt đầu/kết thúc hoặc không có hoạt động |
| TC-26 P1 | Sửa/xóa hoạt động | Sửa Cà phê sáng đổi giờ/tên địa điểm hoặc xóa tên địa điểm → Lưu; thêm một hoạt động thử rồi Sửa → Xóa → xác nhận | Sửa lưu đúng, xóa tên địa điểm không xóa địa chỉ; hoạt động cũ không có tên riêng vẫn hiển thị địa điểm; xóa bỏ đúng mục |
| TC-27 P1 | Chuyển hoạt động sang ngày khác | Sửa ngày của hoạt động trong form. Trên desktop thử kéo thả sang thẻ ngày khác | Mục chuyển đúng ngày; không xuất hiện hai lần; không cho lưu ngày ngoài chuyến |
| TC-28 P2 | Bản đồ, chỉ đường, thời tiết | Nhập tên/địa chỉ hoặc link HTTPS Google Maps vào hoạt động, chọn Chỉ đường; thử link web không phải bản đồ; Chọn từng hoạt động trong Bản đồ trong ngày, Hiển thị/Ẩn bản đồ, Mở bản đồ; đổi ngày và vào Hôm nay | Tên/địa chỉ tìm đúng trên Maps, link bản đồ mở thẳng; link web khác chỉ là văn bản; điểm đã chọn theo ngày, bản đồ mặc định mở khi đổi ngày/tab và iframe tải khi ở gần vùng nhìn; có thể ẩn/hiện; link rút gọn không có địa chỉ mở trực tiếp; thời tiết lỗi không chặn app |

## 5. Chi phí, ngân sách, bộ lọc, công nợ

Đảm bảo B đã tham gia UAT Đà Lạt trước khi chia cho hai người. Không chuyển tiền thật.

| ID / Ưu tiên | Test case | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- |
| TC-29 P0 | Ghi và chia đều khoản chi | A → Chi phí → Ghi khoản chi; “Bữa ăn UAT”, Ăn uống, 600.000₫, Người trả A, chọn chia A+B → Lưu | Tổng tăng 600.000₫; mỗi người 300.000₫; B nợ A 300.000₫ nếu chưa có khoản khác |
| TC-30 P0 | Chia lẻ VND | Tạo khoản 101₫ trên một chuyến thử chỉ A+B, A trả, chia A+B; xem số tiền mỗi người và công nợ | Tổng phân bổ đúng 101₫ (51₫ và 50₫ theo thứ tự chia); không mất 1₫, không phát sinh số lẻ thập phân |
| TC-30a P0 | Chia riêng từng người | Trên chuyến thử A+B, tạo khoản 1.000₫ A trả; Nhập từng người, A=100₫ B=900₫ → Lưu; mở Sửa đổi tên, tải lại trang; xuất CSV | Tổng 1.000₫, B nợ A 900₫; tên đổi nhưng cách chia giữ nguyên; CSV ghi từng phần chính xác |
| TC-30b P0 | Validation chia riêng | Thử tổng không khớp (100₫ + 800₫), số âm, số thập phân, để trống; sau đó nhập A=0₫ B=1.000₫ và lưu | Không lưu khoản không hợp lệ; 0₫ được phép khi tổng chính xác; B nợ A đúng 1.000₫ |
| TC-31 P0 | Validation khoản chi | Thử 0, âm, số không nguyên hoặc bỏ chọn hết người chia; thử lưu | Không ghi khoản sai; người dùng thấy yêu cầu sửa; tổng tiền không đổi |
| TC-32 P1 | Ngân sách và biểu đồ | So sánh Tổng đã chi, Còn lại khi dưới 2.000.000₫; thêm khoản thử khiến vượt ngân sách; kiểm tra Chi theo danh mục | Số tiền chính xác; Còn lại/Vượt ngân sách đúng; progress và danh mục cập nhật |
| TC-33 P1 | Tìm và lọc lịch sử | Tìm tên khoản chi (không dấu), tên người trả, người chia hoặc ngày; lọc Ăn uống/Di chuyển; Xóa lọc | Danh sách và số kết quả phù hợp; tổng chi phí vẫn là tổng toàn chuyến |
| TC-34 P0 | Sửa và xóa khoản chi | A sửa tên/danh mục/tiền khoản của A; tạo khoản riêng của B rồi B sửa/xóa nó; thử hủy xóa | Tổng, biểu đồ và công nợ tính lại; khoản bị xóa đúng; hủy không thay đổi dữ liệu |
| TC-35 P0 | Giới hạn quyền chỉnh sửa | B xem khoản A; A xem khoản B | B không có Sửa/Xóa khoản A; A có quyền quản lý khoản B; không đổi tác giả lịch sử |
| TC-36 P0 | Ghi nhận đã chuyển | Trên chuyến thử có B nợ A, B hoặc A bấm Đã chuyển → xác nhận (không chuyển tiền thật); tải lại | Công nợ giảm tương ứng, hết nợ hiện Đã cân bằng chi phí; lịch sử ghi một lần, không tự chuyển tiền qua ngân hàng |
| TC-36a P0 | Tối ưu công nợ và lịch sử | Trên chuyến thử có A, B, C, D: A trả 40₫ cho D, B trả 60₫ cho C; C và D xác nhận các gợi ý sau khi giả lập chuyển | Chỉ cần C→B 60₫ và D→A 40₫ (hai lần); tất cả về 0₫; lịch sử 2 khoản; người khác không tự xác nhận thay (trừ chủ chuyến) |
| TC-37 P0 | Chống thay đổi đồng thời | A mở cùng một khoản trong hai tab A; hoặc A và B mở khoản do B ghi (cả hai có quyền sửa). Lưu một phiên trước, sau đó lưu phiên cũ | Phiên cũ báo dữ liệu vừa thay đổi hoặc xung đột; không ghi đè âm thầm; đóng/mở lại để lấy dữ liệu mới |

## 6. Pose Overlay — camera và ảnh sạch

Kiểm tra cùng chuyến UAT Đà Lạt trên Safari iPhone và Chrome Android nếu có. Không quay/chụp người khác khi chưa có đồng ý; dùng ảnh vật thể hoặc môi trường thử.

| ID / Ưu tiên | Test case | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- |
| TC-38 P0 | Bật camera sau | Album → Mở camera Pose Overlay → Bật camera → Cho phép | Camera mở, ưu tiên sau nếu có; hiển thị video và độ phân giải thực tế; không yêu cầu microphone |
| TC-39 P1 | Từ chối & khôi phục quyền | Chặn quyền camera, thử bật; vào cài đặt quyền của trình duyệt để cấp lại rồi bật | Thông báo rõ ràng, không treo app; cấp lại thì mở được nếu thiết bị hỗ trợ |
| TC-40 P1 | Chuyển trước/sau | Bấm Chuyển camera vài lần; kiểm tra lại preview khi chuyển | Đổi đúng camera nếu thiết bị có camera trước/sau; stream cũ dừng, không chạy hai camera đồng thời |
| TC-41 P1 | Dáng có sẵn và opacity | Vuốt thư viện (8 ảnh gồm 6 dáng một người và 2 dáng cặp đôi) và chọn các ảnh phong cách Hàn; mở Nguồn ảnh; kéo độ mờ 10%, 40%, 90% | Ảnh thay đổi đúng, phủ kín khung camera không méo; thu nhỏ để thấy toàn ảnh, nguồn/giấy phép hiển thị; độ mờ trong giới hạn; mặc định khi mới mở 40% |
| TC-42 P1 | Ảnh mẫu cá nhân | Chọn Ảnh từ máy, chọn ảnh JPEG/PNG thử từ máy; thử một ảnh không đọc được | Ảnh hiển thị làm overlay hoặc lỗi rõ nếu không đọc được; ảnh mẫu không tự tạo ảnh trong album |
| TC-43 P1 | Cảm ứng và điều khiển | Kéo 1 ngón, pinch/rotate 2 ngón; khóa rồi thử kéo/zoom/xoay; mở khóa, lật, ẩn/hiện, zoom/xoay nút và Reset | Transform mượt, khóa ngăn thay đổi vị trí/scale/rotation, flip/hide hoạt động; Reset đưa transform về mặc định và mở khóa |
| TC-44 P1 | Hẹn giờ | Chọn 3s, 5s rồi 10s; thử đếm ngược và Hủy hẹn giờ; chọn Tắt | Đếm ngược đúng khoảng thời gian, hủy không tạo ảnh, Tắt chụp ngay |
| TC-45 P0 | JPEG/PNG sạch | Chọn một dáng dễ phân biệt, chụp JPEG và PNG; kiểm tra preview và tải file | Ảnh không có overlay; định dạng đúng, ảnh khớp preview và giữ độ phân giải trong giới hạn hỗ trợ |
| TC-46 P1 | Chụp lại, tải, chia sẻ | Chụp → Chụp lại; chụp lần nữa; Tải ảnh; thử Chia sẻ nếu có | Có preview mới, file mở được; native share tùy thiết bị; tải/chia sẻ không tự ghi album |
| TC-47 P0 | Lưu album có chủ đích | Chụp → chưa Lưu album, quay lại và kiểm tra; sau đó chụp ảnh thử khác → Lưu album → chờ Đã lưu | Ảnh chưa lưu không xuất hiện; ảnh đã lưu xuất hiện đúng một lần trong album; không lưu trùng khi bấm lại |
| TC-48 P1 | Dừng camera/đổi màn hình | Đóng camera hoặc ẩn tab sau khi bật; quay lại; thử thoát lúc cấp quyền đang chờ | Camera indicator tắt khi không dùng; không giữ stream sau khi đóng; có thể bật lại |
| TC-48A P1 | Chế độ tập trung & xoay màn hình | Chỉnh dáng, độ mờ, định dạng/hẹn giờ; bật biểu tượng mở rộng, chỉnh độ mờ, thử dọc/ngang trên iPhone/Android; bấm thu gọn hoặc Escape | Vùng camera lớn hơn, đúng tỉ lệ khung ảnh, không cuộn ngang; vẫn chỉnh được độ mờ, thấy nút chụp/hủy hẹn giờ và đóng camera; giá trị độ mờ mới được giữ lại, các công cụ cũ trở lại khi thoát |
| TC-48B P0 | Lưới 3 × 3 và ảnh sạch | Bật/tắt biểu tượng lưới; bật lưới và tập trung, chụp ảnh JPEG/PNG rồi xem/tải; chụp lại và dùng nút Back của trình duyệt | Lưới có 2 đường ngang/2 đường dọc khớp khung video; file và preview không chứa lưới hoặc dáng mẫu; thao tác lưu/tải vẫn hiện và camera tắt khi rời màn hình |

## 7. Album, quyền ảnh và xóa chuyến có ảnh

| ID / Ưu tiên | Test case | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- |
| TC-49 P1 | Album rỗng, refresh và xem gốc | Mở album chuyến chưa có ảnh; lưu một ảnh thử, mở album, làm mới, chạm thumbnail → Tải ảnh gốc | Rỗng có thông báo, sau lưu hiện thumbnail; ảnh gốc mở/tải được, không bị crop như thumbnail |
| TC-50 P0 | Quyền xem ảnh | A lưu ảnh UAT; B vào cùng chuyến; C chưa tham gia thử mở album qua URL | B xem ảnh nhóm được, C không đọc được; ảnh không xuất hiện ở chuyến khác |
| TC-51 P0 | Quyền xóa ảnh | B thử xóa ảnh A; B lưu ảnh của mình và xóa; A thử xóa ảnh UAT do thành viên tải; thử hủy xác nhận | B không có nút xóa ảnh A; B xóa ảnh của mình; A có quyền xóa ảnh nhóm; hủy không xóa |
| TC-52 P0 | Thu hồi quyền ảnh | Sau khi chạy TC-21 gỡ B khỏi UAT, B làm mới album hoặc URL album từng mở | Không thể đọc/tải ảnh từ server; dữ liệu họ đã tải về máy trước đó không thể thu hồi từ thiết bị |
| TC-53 P0 | Xóa chuyến còn ảnh | Trên chuyến UAT riêng có một ảnh thử, chủ chuyến thử Xóa chuyến đi; sau đó xóa ảnh trong album và thử xóa chuyến lại | Hệ thống không xóa chuyến khi còn ảnh; xóa ảnh xong mới xóa chuyến được; không tác động chuyến khác |

## 8. Checklist hành lý

| ID / Ưu tiên | Test case | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- |
| TC-54 P1 | Gợi ý theo điểm đến | A → Lịch trình → Chuẩn bị hành lý → Thêm gợi ý theo điểm đến; kiểm tra lại nút sau khi thêm | Có các mục theo nhóm/điểm đến; không thêm trùng; nút báo đã thêm khi không còn gợi ý |
| TC-55 P1 | Thêm, tick, lọc | Nhập “Kính râm UAT”, chọn nhóm → Thêm; tích dấu tick, chọn Còn thiếu rồi Tất cả | Mục mới xuất hiện; tiến độ tăng và mục đã tick không nằm trong Còn thiếu |
| TC-56 P1 | Reset và xóa mục | Chọn Bỏ đánh dấu rồi xác nhận; xóa một mục UAT qua thùng rác | Reset bỏ tick nhưng không xóa danh sách; xóa chỉ bỏ đúng mục |
| TC-57 P0 | Checklist riêng tư | A tạo checklist; B vào checklist cùng chuyến và thêm mục khác; đổi thiết bị/trình duyệt A làm mới | A/B có checklist riêng, không xem được của nhau (kể cả chủ chuyến); A đăng nhập đúng tài khoản thấy danh sách đã lưu |

## 9. Xuất dữ liệu và cài màn hình chính

| ID / Ưu tiên | Test case | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- |
| TC-58 P0 | TXT và sao chép lịch | Lịch trình → Tổng hợp & xuất → Tải lịch TXT → mở file ngoại tuyến; Sao chép lịch và dán ra nơi thử | Nội dung đúng ngày/giờ/hoạt động và dấu tiếng Việt; không kèm số tiền/công nợ; nếu clipboard lỗi có vùng sao chép thủ công |
| TC-59 P0 | In/Lưu PDF và chi phí tùy chọn | In / Lưu PDF mặc định; kiểm tra preview. Bật Kèm chi phí và công nợ trong bản in/PDF, kiểm tra lại | Bản mặc định không có chi phí, bản bật tùy chọn có đúng số liệu, sidebar/tab và nút thao tác không xuất hiện trong bản in |
| TC-60 P1 | CSV chi phí | Bấm CSV chi phí, mở file trên Excel/Google Sheets của tài khoản test | Đúng khoản chi, ngày, danh mục, VND và người liên quan; tiếng Việt không lỗi; file chứa tài chính, chỉ chia sẻ đúng đối tượng |
| TC-61 P2 | Chia sẻ lịch/ảnh | Thử Chia sẻ lịch hoặc Chia sẻ ảnh trên thiết bị hỗ trợ; hủy share sheet | Hiện share sheet phù hợp; hủy không gửi gì; không hỗ trợ thì dùng tải/sao chép |
| TC-62 P2 | Cài biểu tượng app | Avatar → Cài đặt → Thêm ViVu vào màn hình chính; Safari iPhone và Chrome Android thêm home screen | Biểu tượng ViVu mở được trang đúng; hướng dẫn có sẵn; không khẳng định chạy offline toàn bộ app |

## 10. Đồng bộ, UX mobile và môi trường mạng

| ID / Ưu tiên | Test case | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- |
| TC-63 P0 | Đồng bộ hai tài khoản | A/B mở cùng chuyến; A thêm/sửa hoạt động hoặc khoản chi; B không tải lại trang, chờ Realtime/polling, hoặc chuyển focus | B nhận bản cập nhật; polling thường trong khoảng 30s khi trang hiển thị; tránh mất dữ liệu cũ; quyền vẫn được kiểm tra |
| TC-64 P1 | Điều hướng mượt | Đã mở một chuyến, bấm tuần tự cả 5 tab rồi bấm lại, Back/Forward; thử mạng chậm | Không reload toàn trang hay hiện “Đang tải chuyến đi” mỗi lần đổi tab; tab active đúng; Album/checklist có thể tải dữ liệu riêng khi cần |
| TC-65 P0 | Mất kết nối và phục hồi | Khi đang mở chuyến, ngắt mạng thử, thực hiện đọc hoặc lưu một mục thử; sửa dữ liệu bằng A khác; kết nối lại | Có báo mất kết nối/lỗi phù hợp, không báo lưu thành công giả; không tự ghi đè, đồng bộ lại khi có mạng |
| TC-66 P1 | Menu, responsive và form | Thử 320/375/390/430px (điện thoại), tablet/desktop; tên hồ sơ/chuyến dài; mở avatar, click ngoài/Escape; mở các form với bàn phím | Không tràn ngang trang, menu không cắt, logo/avatar không dính, mỗi tab đúng active, form cuộn và nút lưu/đóng sử dụng được |
| TC-67 P2 | Chế độ demo (local) | Mở bản demo được cấu hình riêng (không thay đổi cấu hình production); tạo/chỉnh trip, checklist, lưu ảnh, tải lại | Dữ liệu demo lưu tại trình duyệt/thiết bị; không đồng bộ tài khoản, không mời online, không ảnh hưởng dữ liệu Supabase |

## Mẫu báo cáo kết quả

| Case ID | Thiết bị / tài khoản | Kết quả thực tế | Trạng thái | Bằng chứng / ghi chú |
| --- | --- | --- | --- | --- |
| TC-01 | iPhone Safari / A | | | |
| TC-29 | Desktop / A+B | | | |
| TC-45 | Android Chrome / A | | | |

**Tiêu chí phát hành đề xuất:** toàn bộ case P0 phải PASS trên môi trường mục tiêu; case P1 lỗi phải được review và quyết định rõ trước khi phát hành; ghi N/A cho tính năng tùy hỗ trợ của trình duyệt. Không đánh dấu PASS chỉ dựa trên unit/E2E giả lập. Với camera, share sheet, Google/OTP thật, Realtime/Storage hosted và cài home screen, cần kiểm tra trên thiết bị/môi trường thật.

Bộ này có 67 case thủ công; không phải là CI/CD và không tự chạy bất kỳ migration hoặc thao tác xóa nào.


### UAT bổ sung — Thành viên chưa có tài khoản

| Test case | Thao tác | Kết quả mong đợi |
| --- | --- | --- |
| TC-MEM-01 P0 | A tạo chuyến với hai tên thủ công; lưu và tải lại | Chỉ có A là chủ chuyến, hai tên có nhãn chưa liên kết; có thể chọn để chia chi phí |
| TC-MEM-02 P0 | A thêm người trong tab Thành viên, B thử thêm người | A thêm thành công; B không có quyền |
| TC-MEM-03 P0 | A ghi chi phí cho người thủ công; B mở lời mời, chọn đúng tên; tải lại | B thay cho người thủ công; không nhân đôi; chi phí và thanh toán giữ nguyên số tiền |
| TC-MEM-04 P0 | C mở cùng lời mời và chọn người vừa được B liên kết; thử link đã thu hồi | Không thể liên kết trùng; link thu hồi không dùng được |
| TC-MEM-05 P1 | C chọn tạo thành viên mới, không chọn tên sẵn có | Thêm tài khoản C, không thay đổi tên hoặc lịch sử người khác |
