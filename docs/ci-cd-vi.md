# ViVu — CI/CD ứng dụng và database

## Cách release

1. Thêm code và, nếu cần đổi database, tạo file SQL mới có version kế tiếp
   (`010_ten_thay_doi.sql`, `011_...`). Không sửa/xóa hoặc đổi tên các migration
   đã có. Với phiên bản mới, không thêm BEGIN/COMMIT cấp ngoài: Supabase CLI
   thực thi SQL và ghi history trong cùng transaction. Migration 010/011 có `lock_timeout=5s`: nếu bị giao dịch khác giữ lock, pipeline dừng an toàn; release lại khi ít traffic sau khi kiểm tra history. PR CI kiểm tra file chỉ được thêm mới; fixture browser, regression
   nâng cấp từ Phase 3 và kiểm tra generated types tự đọc toàn bộ migration chain.
2. Kiểm tra CI xanh, review PR rồi merge vào main. Merge chỉ chạy CI;
   Git integration Vercel không tự triển khai main.
3. Chọn Actions → ViVu CI/CD → Run workflow → main. Nếu release có migration mới,
   kiểm tra SQL, thử trên staging và xác nhận backup/recovery trước khi tích
   `confirm_database_changes`. Nếu chỉ release app, để ô này bỏ tích.
4. Chờ CI pass, sau đó Review deployments → production → Approve and deploy.
5. CD build app bằng cấu hình production, kiểm tra URL Supabase trùng project
   migration, kết nối qua Session pooler, kiểm tra history và dry-run. App-only
   release không thực thi SQL; nếu có pending migration mà chưa xác nhận,
   job dừng trước mọi thay đổi. Nếu đã xác nhận, CLI chạy đúng các migration mới,
   xác nhận history đã cập nhật, rồi deploy bản build lên Vercel.

Nếu migration thất bại, job không deploy website. Những migration trước đó
đã commit có thể vẫn được áp dụng; kiểm tra lịch sử và sửa theo hướng forward,
không tự rollback hoặc repair lại history. Không chạy SQL Editor để thay đổi
schema production bên ngoài quy trình. Migration phải backward-compatible với
app đang live; dùng expand/contract nếu phải đổi cấu trúc hoặc xóa dữ liệu.
Rollback Vercel không rollback database.

## Thiết lập GitHub

Environment `production`: Required reviewers (người dùng duyệt), chỉ main,
không cho admin bypass. Không bật prevent self-review nếu người dùng tự duyệt.

Environment secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`,
`SUPABASE_PROJECT_ID`, `SUPABASE_DB_PASSWORD`. Environment variable:
`SUPABASE_POOLER_HOST` (Supabase Connect → Session pooler → hostname, không
kèm port hoặc password; runner dùng port 5432 IPv4). Không commit secrets.
Token Supabase Management API không cần cho kết nối database URL trực tiếp.

## Baseline 001–009

Workflow Supabase baseline 001-009 đã chạy thành công một lần, ghi lại lịch sử
của các file SQL được thực thi thủ công trước khi dùng CLI. Không chạy workflow
baseline lại. Chỉ dùng `migration repair` khi có sự cố history và đã kiểm tra
schema thực tế. Không dùng `db reset --remote`.

Supabase Free không có scheduled backup. Chuẩn bị bản backup có thể khôi phục
và thử migration trên môi trường staging riêng trước những thay đổi thật,
đặc biệt với dữ liệu production. Không upload database dump chứa dữ liệu người
dùng vào artifact của public repo. CI còn có job PostgreSQL thật tạm thời kiểm tra Supabase CLI nâng cấp từ baseline, rollback SQL và history khi lỗi, không cần secret production. CI PGlite là fixture cô lập, không thay thế
việc kiểm thử tính năng hosted (Auth, Realtime, Storage, extensions).
