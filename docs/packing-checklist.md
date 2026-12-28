# ViVu — Checklist hành lý cá nhân

Trong Lịch trình của mỗi chuyến → **Chuẩn bị hành lý**. Checklist gợi ý đồ dùng theo điểm đến (biển, núi/Đà Lạt, địa điểm khác), cho phép bổ sung theo nhóm, đánh dấu đã chuẩn bị, lọc các mục còn thiếu, theo dõi tiến độ và bỏ đánh dấu để dùng lại cho lượt về.

- **Live:** mỗi người có checklist riêng trong chuyến và đồng bộ giữa thiết bị. Chủ chuyến cũng không đọc được checklist của thành viên khác. Không gắn checklist vào JSONB trip hoặc version của nhóm.
- **Demo:** lưu riêng theo tài khoản demo và chuyến trong localStorage, không tự chuyển vào Supabase.
- Gợi ý sử dụng từ khóa/địa danh được lập sẵn trên thiết bị, không dùng AI hay gọi API. Chuyến đi có nhiều điểm đến có thể nhận cả gợi ý biển và núi; hãy tự kiểm tra theo thời tiết, hoạt động thực tế.
- Nút thêm gợi ý chỉ bổ sung mục chưa có, không tạo trùng hay reset những mục đã chuẩn bị. Tối đa 200 mục/người/chuyến.

## Database

Áp dụng `008_packing_checklist.sql` sau 007 trên staging trước khi merge PR. Table `vivu.packing_items` có RLS SELECT của chính mình và active membership, không cấp quyền ghi trực tiếp. RPC `public.packing` dùng auth.uid và kiểm lại membership dưới khóa dòng chuyến cho mỗi mutation; không cần expose schema `vivu` qua Data API. Chỉ sửa mục của actor, server tự gán owner và done mặc định. Nếu thành viên rời/bị gỡ, không thể đọc checklist cho chuyến đó; dữ liệu được giữ nếu họ tham gia lại. Xóa chuyến xóa checklist theo FK cascade.

## Verification

```powershell
npm.cmd test
npm.cmd run test:db
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run test:e2e
npm.cmd run build
```

Unit test kiểm tra template theo điểm đến, tránh trùng và toggle/reset/remove. PostgreSQL test kiểm tra hai tài khoản độc lập, owner không đọc được member, outsider/removal, mutation và cascade. Browser test dùng hai tài khoản với DB giả lập local, không tác động Supabase hosted.

Test tay: Lan thêm gợi ý và tick giấy tờ, tải lại; Minh mở checklist cùng chuyến phải có danh sách riêng. Minh thêm một mục, Lan không thấy. Mở tài khoản Lan ở trình duyệt thứ hai để xác nhận trạng thái đồng bộ.
