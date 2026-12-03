# ClassHub: SQL, RLS và kiểm thử

Cài đặt PRD v0.5 (mục 3 đến 11) trên Supabase/PostgreSQL. Các migration chạy theo thứ tự tên file.

| File | Nội dung |
|---|---|
| `migrations/20261114000100_schema.sql` | 23 bảng (22 bảng ERD v2 + `invite_attempts`), khóa ngoại kép theo `workspace_id`, ràng buộc duy nhất/CHECK (PRD 11.3) |
| `migrations/20261114000200_rls.sql` | Thu hết quyền mặc định, hàm trợ giúp RLS, policy từng bảng, quyền theo cột |
| `migrations/20261114000300_domain_functions.sql` | Trigger đồng bộ quyền theo lớp, máy trạng thái đơn, và RPC: mã mời, đơn hàng, hoàn tiền, quyền thủ công, tiến độ video, nhật ký |
| `migrations/20261114000400_account_type.sql` | Vai trò tài khoản (D-06): `users.account_type`, chỉ giáo viên tạo được workspace |
| `migrations/20261114000500_teacher_not_student.sql` | Tài khoản giáo viên không đóng vai học sinh (D-07): trigger + kiểm tra sớm ở `create_order`, `redeem_invite_code` |
| `migrations/20261114000600_course_editor.sql` | Thông tin khóa học, bucket riêng cho học liệu và RPC xác nhận tải |
| `tests/database/classhub.test.sql` | 329 kiểm tra pgTAP (file sinh tự động). Chỉ để file test ở `supabase/tests`, vì `supabase test db` chạy đệ quy mọi `.sql` trong đó |
| `../tools/db-tests/` | Mã nguồn test (`src/`), mock Supabase cho Postgres thường (`support/`), kiểm tra đồng thời (`concurrency/`), `build.sh`, `run_local.sh` |

## Chạy test

```bash
# Supabase CLI (khuyến nghị)
supabase db reset && supabase test db

# PostgreSQL thường + pgTAP (dùng mock ở tools/db-tests/support)
bash tools/db-tests/run_local.sh
```

Sửa test ở `tools/db-tests/src/*.sql`, rồi chạy `bash tools/db-tests/build.sh` để sinh lại `supabase/tests/database/classhub.test.sql`.

## Quy tắc ghi dữ liệu (quan trọng cho `/lib/access` và Next.js)

- **Chỉ đọc qua REST:** `invite_codes`, `join_requests`, `orders`, `payments`, `refunds`, `course_access_grants`, `lesson_progress`, `video_watch_segments`, `audit_logs`. Muốn ghi phải gọi RPC.
- **Ghi trực tiếp được (RLS + quyền theo cột):** `workspaces` (chỉ tài khoản giáo viên), `students` (không có `user_id`), `classes`, `class_members` (chỉ `status`, nguồn `teacher`/`excel`), `class_sessions`, `attendance`, `courses`, `course_sections`, `lessons`, `lesson_assets` (chỉ thêm và `retired_at`), `class_courses`, `course_offerings`.
- **Học liệu trên Storage:** `finish_lesson_upload` xác nhận tệp MP4, WebM hoặc PDF trong bucket riêng. Giáo viên chủ workspace được tải lên và lấy URL có chữ ký để xem trước. Pipeline nhà cung cấp video vẫn có thể cập nhật `status` và `provider_asset_id` theo luồng riêng.
- Lỗi nghiệp vụ là `RAISE EXCEPTION` mã `P0001`, `message` là mã lỗi (`CLASS_FULL`, `ALREADY_ENROLLED`, `TEACHER_CANNOT_BE_STUDENT`...). `redeem_invite_code` trả jsonb `{ok:false,error}` để lần thử sai vẫn được ghi.

| RPC | Gọi bởi | Ghi chú |
|---|---|---|
| `create_invite_code`, `revoke_invite_code`, `decide_join_request` | giáo viên | mã sinh phía server |
| `redeem_invite_code` | học sinh | liên kết tài khoản theo PRD mục 3 |
| `create_order`, `record_payment`, `cancel_order` | học sinh (giáo viên cũng gọi được `record_payment`, `cancel_order`) | `create_order` trả lại đơn mở nếu đã có |
| `confirm_order`, `reject_order`, `record_refund` | giáo viên | `confirm_order` idempotent |
| `grant_course_access_manual`, `revoke_course_access`, `log_student_export` | giáo viên | bắt buộc lý do |
| `can_view_lesson`, `get_lesson_assets`, `offering_seats_open` | đăng nhập | server gọi `can_view_lesson` bằng JWT người dùng **trước** khi cấp signed URL |
| `record_watch_segment` | học sinh | tính thời gian xem duy nhất theo hợp các đoạn |
| `admin_open_support_session` | quản trị viên | gọi trước khi dùng `service_role` đọc dữ liệu tenant |
| `expire_pending_orders` | `service_role` | cần lên lịch (pg_cron hoặc Edge Function) |

## Độ phủ theo PRD

SEC-01 đến SEC-07, D-06, D-07, AP-01 đến AP-10, BR-01, BR-03, BR-04, BR-05, BR-07 đến BR-10, BR-12, AC-02, AC-03, AC-05 đến AC-12, EX-01 đến EX-15. EX-05 và tranh chấp chỗ cuối được kiểm cả đồng thời thật.

Kiểm thử đột biến đã làm: phá lần lượt policy `students`, trigger sĩ số, guard trạng thái đơn, quyền ghi `grants`, trigger bất biến nhật ký, policy `lesson_assets`, trigger đồng bộ quyền theo lớp, các cơ chế vai trò tài khoản (D-06) và ba trigger của D-07. Tất cả đều bị test bắt.

## Chưa làm hoặc chưa kiểm chứng

- **Chưa chạy trên Supabase thật.** Đã chạy trên PostgreSQL 16 với mock `auth` (`tools/db-tests/support`). Cần chạy `supabase test db` để xác nhận khác biệt: vai trò `postgres` có BYPASSRLS, cột của `auth.users`, schema `extensions`, quyền mặc định của `supabase_admin`.
- Còn cần policy Storage cho ảnh bìa tải lên và minh chứng chuyển khoản. Ảnh bìa hiện nhận URL HTTPS.
- Chưa có phần máy chủ của cổng hỗ trợ quản trị (chỉ có hàm ghi nhật ký mở phiên).
- Tỷ lệ hoàn thành khóa (BR-06) tính ở tầng ứng dụng/báo cáo, chưa có view.
- Nhập Excel (BR-11) làm ở tầng ứng dụng; DB chỉ bảo vệ bằng ràng buộc duy nhất.

## Quyết định cần bạn xác nhận

1. **Vai trò là tự chọn lúc đăng ký (D-06).** Form gửi `options.data = { account_type: 'teacher' }` khi `signUp`; trigger chép một lần, giá trị khác `teacher` thành `student`. Vì người dùng tự gửi metadata, bất kỳ ai cũng có thể chọn "giáo viên". Muốn duyệt giáo viên, chuyển nguồn sang `app_metadata` (chỉ server ghi được, tạo tài khoản qua Admin API).
   Đăng nhập Google không mang theo lựa chọn vai trò nên luôn ra tài khoản học sinh; MVP chỉ cho giáo viên đăng ký bằng email.
2. **Giới hạn đoạn xem 900 giây và ngưỡng hoàn thành 0,92** là tham số trong `app.max_segment_sec()` và `app.completion_threshold()`. Player thật nên báo đoạn ngắn hơn nhiều; giới hạn này chỉ chặn việc báo cả video trong một lần.
3. **`audit_logs.actor_user_id` không có khóa ngoại** để nhật ký còn nguyên khi tài khoản bị xóa.
4. **Bài học chỉ xuất bản khi có ít nhất một học liệu `ready`**, nên chưa có bài chỉ gồm văn bản.

## Các migration lát 4–8

| Migration | Nội dung |
|---|---|
| `20261114000700_student_media.sql` | Vai trò ký học liệu riêng và tra cứu khóa tệp cho bài đã xuất bản |
| `20261114000800_payment_and_support.sql` | Cấu hình tài khoản nhận tiền, hướng dẫn chuyển khoản theo đơn và phiên hỗ trợ nhật ký |
| `20261114000900_class_operations.sql` | Điểm danh theo lớp và nhập học sinh theo lô, có kết quả từng dòng |
| `20261114001000_reports.sql` | Tổng hợp tiến độ khóa học và chuyên cần của lớp |
| `20261114001100_workflow_guards.sql` | Chặn ghi nhận thanh toán quá hạn, đọc yêu cầu tham gia theo lớp và bổ sung thời lượng video cũ |

`course-editor.test.sql` và `remaining-slices.test.sql` bổ sung kiểm tra quyền ký, nhập Excel, điểm danh và phiên hỗ trợ. `expire_pending_orders()` có thể được lập lịch trong môi trường triển khai để dọn toàn bộ đơn quá hạn. Ứng dụng cũng tự cập nhật đơn quá hạn trong phạm vi người đang thao tác.


Nếu migration ký học liệu báo cảnh báo không thể gán `classhub_media_signer` cho một vai trò dịch vụ, các luồng thông thường vẫn dùng được. Trước khi bật phát học liệu cho học sinh, quản trị viên Supabase phải cấp các quyền được báo thiếu từ tài khoản PostgreSQL được phép thay đổi vai trò dịch vụ. Giữ `CLASSHUB_STORAGE_SIGNER_JWT` trống cho đến khi cấu hình đó sẵn sàng.
