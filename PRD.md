# ClassHub — PRD v0.5

| | |
|---|---|
| Phiên bản | 0.5 (15/11/2026) |
| Trạng thái | Đã chốt D-01 đến D-07. SQL + RLS đã viết (`supabase/`), chờ chạy trên Supabase thật |
| Nguồn | Mockup, ERD v1 (14 bảng), 25 màn hình CL/CO/ST, ma trận phân quyền, 12 tiêu chí nghiệm thu, 15 ngoại lệ |

## 0. Cách dùng tài liệu này

- Mã tham chiếu: **D-xx** quyết định, **AP-xx** chính sách truy cập, **BR-xx** quy tắc nghiệp vụ, **AC-xx** nghiệm thu, **EX-xx** ngoại lệ, **SEC-xx** bảo mật, **Q-xx** câu hỏi mở. Màn hình theo mã CL / CO / ST / AU / DB / AD.
- Khi prompt cho AI, trỏ đúng mã: *"Đọc PRD.md mục 10 (BR-03) và EX-05, rồi lập kế hoạch cho hàm xác nhận đơn."*
- Khi hai phần mâu thuẫn, **mục 4 (quyết định) thắng**.

## 1. Tổng quan

**Sản phẩm:** Giáo viên dùng ClassHub để quản lý lớp học, bán khóa học video/tài liệu và theo dõi học sinh, nhằm gom lớp, học liệu, thanh toán và chuyên cần vào một nơi.

**Mục tiêu MVP**
1. Giáo viên dựng được lớp, danh sách học sinh và lịch học/điểm danh.
2. Giáo viên dựng được khóa học và dùng một khóa cho nhiều lớp.
3. Giáo viên bán được hai loại gói (tự học, theo lớp) và học sinh chỉ xem được nội dung đã có quyền.

**Ngoài phạm vi MVP (P2):** bài kiểm tra, ngân hàng câu hỏi, chấm bài; học thử; mã giảm giá; danh sách chờ; cổng thanh toán tự động; gói thuê bao; nhiều giáo viên/trợ giảng trong một workspace; ứng dụng native.

## 2. Thuật ngữ

| Thuật ngữ | Bảng | Nghĩa |
|---|---|---|
| Workspace | `WORKSPACES` | Không gian dữ liệu của một giáo viên. Đơn vị cô lập dữ liệu (tenant). |
| Lớp | `CLASSES` | Nhóm học sinh có lịch học, điểm danh (cohort). Không chứa nội dung. |
| Khóa học | `COURSES` | Nội dung: chương, bài học, học liệu. Dùng lại được cho nhiều lớp và nhiều gói. |
| Gói bán | `COURSE_OFFERINGS` | Cách bán một khóa: `self_paced` (tự học) hoặc `class_bound` (theo lớp), kèm giá và thời hạn. |
| Đơn hàng | `ORDERS` | Một lần học sinh đặt mua một gói. Giá được chụp lại lúc tạo đơn. |
| Quyền truy cập | `COURSE_ACCESS_GRANTS` | Quyền xem một khóa của một học sinh. **Nguồn sự thật duy nhất** về việc ai xem được gì. |
| Hồ sơ học sinh | `STUDENTS` | Bản ghi học sinh thuộc một workspace. Có thể chưa liên kết tài khoản (`user_id` null). |

Hai khái niệm dễ lẫn nhất: **gói** là thứ đem bán, **quyền** là kết quả sau khi mua (hoặc sau khi vào lớp).

## 3. Vai trò và mô hình tenant

| Vai trò | Xác định bằng |
|---|---|
| Giáo viên | `USERS.account_type = 'teacher'`, chọn khi đăng ký và **không đổi được** (D-06). Chỉ loại tài khoản này tạo được `WORKSPACES` (`owner_user_id`). MVP: một giáo viên một workspace, một workspace một chủ sở hữu. **Không** có hồ sơ `STUDENTS`, không mua khóa, không nhập mã lớp (D-07). |
| Học sinh | `USERS.account_type = 'student'` (mặc định). Có một hoặc nhiều dòng `STUDENTS` (mỗi workspace một dòng) trỏ về `user_id`. Không tạo được workspace. |
| Quản trị viên nền tảng | `USERS.platform_role = 'admin'`. **Không** có quyền đọc dữ liệu tenant trực tiếp qua RLS; chỉ qua cổng hỗ trợ (BR-08). |

**Quy tắc tenant**
- Mọi bảng trừ `USERS` có `workspace_id`. Khóa ngoại giữa các bảng tenant dùng khóa kép `(workspace_id, id)` để không thể trỏ chéo workspace.
- Giáo viên đọc/ghi mọi dòng có `workspace_id` thuộc workspace mình sở hữu.
- Học sinh chỉ đọc các dòng gắn với `STUDENTS.id` của chính mình (và danh mục khóa/gói đang bán của workspace).

**Liên kết tài khoản học sinh (D-03)**

| Tình huống khi học sinh nhập mã lớp | Kết quả |
|---|---|
| Email **đã xác minh** khớp đúng một hồ sơ chưa liên kết, lớp `join_mode = auto` | Liên kết tự động, vào lớp |
| Như trên nhưng lớp `join_mode = approval` | Tạo `JOIN_REQUESTS` (có `matched_student_id`), chờ giáo viên duyệt |
| Chỉ khớp số điện thoại (SĐT chưa xác minh) | Luôn chờ giáo viên duyệt |
| Khớp nhiều hồ sơ | Chờ duyệt, giáo viên chọn hồ sơ đúng |
| Không khớp hồ sơ nào | Lớp `auto`: tạo hồ sơ mới và vào lớp. Lớp `approval`: chờ duyệt |

Ràng buộc: một hồ sơ liên kết tối đa một tài khoản; một tài khoản tối đa một hồ sơ trong mỗi workspace.

## 4. Quyết định đã chốt

| Mã | Quyết định | Hệ quả |
|---|---|---|
| **D-01** | Bài kiểm tra chuyển sang **P2** | Bỏ khỏi AC-04 và AC-11. CO-04 không gắn bài kiểm tra. CL-09 là P2. Menu "Bài kiểm tra", "Ngân hàng câu hỏi" và thẻ "Bài cần chấm" của mockup ẩn ở MVP. Không tạo bảng cho nhóm này. |
| **D-02** | ERD v2 bổ sung 8 bảng | `WORKSPACES`, `INVITE_CODES`, `JOIN_REQUESTS`, `PAYMENTS`, `REFUNDS`, `LESSON_ASSETS`, `VIDEO_WATCH_SEGMENTS`, `AUDIT_LOGS`. Chi tiết mục 11. |
| **D-03** | Mỗi giáo viên một workspace; `STUDENTS` có `workspace_id`; liên kết tài khoản theo bảng mục 3 | Toàn bộ RLS dựa trên `workspace_id`. |
| **D-04** | Chính sách truy cập theo mục 7 (AP-01 đến AP-10) | Mọi "theo chính sách đã công bố" trong spec trỏ về mục này. |
| **D-05** | Ma trận phân quyền v2 (mục 6); quản trị viên chỉ truy cập qua cổng hỗ trợ có lý do bắt buộc và ghi `AUDIT_LOGS` | |
| **D-06** | Vai trò (giáo viên / học sinh) được thiết lập **ngay khi tạo tài khoản** và không đổi được; **chỉ giáo viên** tạo được workspace | `USERS.account_type`. Form đăng ký gửi `account_type` trong metadata; trigger chép một lần lúc tạo tài khoản, mọi giá trị khác `teacher` thành `student`. Chặn ở hai tầng: policy RLS và trigger trên `WORKSPACES`. Vai trò là tự chọn, không có bước duyệt giáo viên. |
| **D-07** | Tài khoản giáo viên **không đóng vai học sinh**: không mua khóa, không nhập mã lớp, không có hồ sơ học sinh, ở mọi workspace (kể cả của chính mình) | `create_order` báo `TEACHER_CANNOT_BE_STUDENT`; `redeem_invite_code` trả `{ok:false, error:'TEACHER_CANNOT_BE_STUDENT'}`. Trigger chặn tại `STUDENTS.user_id`, `JOIN_REQUESTS.user_id`, `ORDERS.buyer_user_id`. Giáo viên muốn học khóa của người khác phải dùng tài khoản học sinh riêng. |

## 5. Ưu tiên phạm vi

| Ưu tiên | Hạng mục | Mức độ |
|---|---|---|
| P0 | Tài khoản, phân quyền, lớp và thành viên | Bắt buộc |
| P0 | Khóa học, chương, bài học và học liệu | Bắt buộc |
| P0 | Phân phối học liệu theo lớp | Bắt buộc |
| P0 | Quyền truy cập bài học | Bắt buộc |
| P0 | Ghi nhật ký thao tác (bảng `AUDIT_LOGS`, ghi từ lát 1) | Bắt buộc |
| P1 | Mã mời đầy đủ, nhập Excel, quản lý yêu cầu tham gia | MVP |
| P1 | Gói tự học và gói học theo lớp | MVP |
| P1 | Đơn hàng, xác nhận chuyển khoản, cấp quyền, hoàn tiền | MVP |
| P1 | Lịch học, điểm danh và tiến độ video | MVP |
| P1 | Giao diện nhật ký thao tác | MVP |
| P2 | Bài kiểm tra, ngân hàng câu hỏi, chấm bài (D-01) | Sau MVP |
| P2 | Học thử, mã giảm giá, danh sách chờ nâng cao | Sau MVP |
| P2 | Cổng thanh toán tự động, gói thuê bao | Sau MVP |

Ghi chú: nhập Excel (một phần của CL-04) là P1; thêm học sinh thủ công là P0.

## 6. Ma trận phân quyền v2

Ký hiệu: ✓ được phép · — không · **Hỗ trợ\*** qua cổng hỗ trợ, bắt buộc nhập lý do, ghi `AUDIT_LOGS`.

| Thao tác | Giáo viên (chủ workspace) | Học sinh | Quản trị viên |
|---|---|---|---|
| Tạo workspace | ✓ (tài khoản loại giáo viên, một lần) | — | — |
| Tạo lớp | ✓ | — | — |
| Sửa và lưu trữ lớp | ✓ | — | Hỗ trợ\* |
| Mời/thêm học sinh, nhập Excel | ✓ | — | — |
| Xin tham gia lớp (nhập mã) | — | ✓ | — |
| Duyệt/từ chối yêu cầu tham gia | ✓ | — | — |
| Tạo và **thu hồi** mã mời | ✓ | — | — |
| Xem danh sách lớp | ✓ | Chỉ lớp mình: tên, lịch, giáo viên, không thấy học sinh khác | Hỗ trợ\* |
| Điểm danh | ✓ ghi | Xem của mình | — |
| Tạo/sửa khóa học | ✓ | — | — |
| **Ẩn/lưu trữ/xóa bài học** | ✓ | — | — |
| Xem bài học | ✓ xem trước | Nếu có quyền (AP-01) | Hỗ trợ\* |
| Gắn khóa học vào lớp | ✓ | — | — |
| Tạo gói bán, đổi giá | ✓ | — | — |
| Tạo đơn mua | — | ✓ | — |
| **Xem/quản lý đơn hàng** | ✓ | Đơn của mình | Hỗ trợ\* |
| Xác nhận thanh toán | ✓ | — | Theo quy trình xử lý\* |
| **Hủy/từ chối đơn** | ✓ | Chỉ hủy đơn của mình khi `pending_payment` | — |
| **Ghi nhận hoàn tiền** | ✓ | — | — |
| **Cấp/thu hồi quyền thủ công** | ✓ (bắt buộc lý do) | — | — |
| Xem tiến độ học sinh | ✓ học sinh của mình | Chỉ bản thân | Hỗ trợ\* |
| Xem báo cáo doanh thu | ✓ của mình | — | Theo phạm vi vận hành |
| **Xuất dữ liệu học sinh** | ✓ (ghi audit) | — | — |
| **Xem nhật ký thao tác** | ✓ của workspace mình | — | Hỗ trợ\* |

## 7. Chính sách truy cập (D-04)

| Mã | Quy tắc |
|---|---|
| AP-01 | **Quyền xem** một khóa = tồn tại grant với `status = active` và (`expires_at` null hoặc lớn hơn `now()`) cho đúng `course_id` và học sinh. Không nơi nào khác quyết định quyền xem. |
| AP-02 | **Thời hạn:** `COURSE_OFFERINGS.access_days` null = vĩnh viễn. Grant chép `expires_at` tại thời điểm cấp. Đổi gói về sau không ảnh hưởng người đã mua. |
| AP-03 | Nhiều grant cho một khóa **cộng gộp**. Hết hạn hoặc thu hồi một grant không ảnh hưởng grant khác. |
| AP-04 | **Ẩn khóa học:** dừng hiển thị trong danh mục và dừng nhận đơn mới. Grant còn hiệu lực **vẫn xem được**. Xóa khóa chỉ cho phép khi chưa từng có đơn hoặc grant; ngược lại chỉ ẩn. |
| AP-05 | **Rời trạng thái `active` của lớp** (bị xóa, tạm nghỉ): thu hồi grant `source = class` của lớp đó (`revoke_reason = left_class`). Quay lại `active`: cấp lại. Grant `source = purchase` và `manual` **giữ nguyên**. |
| AP-06 | **Hoàn tiền toàn phần:** thu hồi grant của đơn đó (`revoke_reason = refund`). **Hoàn một phần:** giữ quyền, trừ khi giáo viên tích `revoke_access`. Với gói `class_bound`, khi thu hồi quyền thì học sinh vào lớp nhờ chính đơn đó (`CLASS_MEMBERS.source = purchase`) cũng chuyển `removed` (mặc định, giáo viên bỏ chọn được), nếu không quyền theo lớp (AP-05) vẫn cho xem. Việc chuyển tiền thật nằm ngoài hệ thống; hệ thống chỉ ghi nhận. |
| AP-07 | **Lưu trữ lớp:** không thu hồi quyền; chặn buổi học mới, thành viên mới, mã mời mới; gói `class_bound` liên kết chuyển `closed`; giữ nguyên điểm danh và tiến độ. |
| AP-08 | **Gắn khóa vào lớp:** cấp grant `source = class` cho mọi thành viên `active`. **Gỡ khóa khỏi lớp:** thu hồi các grant đó; grant `purchase` giữ. |
| AP-09 | **Cấp thủ công:** giáo viên nhập lý do, có thể đặt `expires_at`; ghi audit. |
| AP-10 | **Phát video** chỉ qua endpoint server: kiểm tra AP-01, rồi cấp signed URL ngắn hạn. Không lộ URL gốc. Bài `hidden`, đã xóa hoặc asset chưa `ready` thì không cấp. Giáo viên chủ workspace xem trước không cần grant. |

## 8. Màn hình

Ưu tiên theo D-01. "Lát" tham chiếu mục 15.

### Giáo viên: lớp học

| Mã | Màn hình | Chức năng | Ưu tiên | Lát |
|---|---|---|---|---|
| CL-01 | Danh sách lớp | Tìm kiếm, lọc, xem lớp đang hoạt động, tạo lớp | P0 | 2 |
| CL-02 | Tạo/chỉnh sửa lớp | Nhập thông tin; cấu hình tham gia (`join_mode`, sĩ số) | P0 | 2 |
| CL-03 | Tổng quan lớp | Sĩ số, lịch học, công việc, hoạt động gần đây | P0 | 2 |
| CL-04 | Danh sách học sinh | Thêm tay (P0), nhập Excel (P1), xem trạng thái, chuyển trạng thái thành viên | P0/P1 | 2, 5 |
| CL-05 | Chi tiết học sinh | Hồ sơ, lịch sử tham gia, chuyên cần, tiến độ học | P0 | 2 |
| CL-06 | Lịch học | Tạo và quản lý buổi học | P1 | 7 |
| CL-07 | Điểm danh | Ghi nhận tham gia theo buổi | P1 | 7 |
| CL-08 | Học liệu của lớp | Gắn khóa học vào lớp | P0 | 4 |
| CL-09 | Bài kiểm tra | Giao bài kiểm tra cho lớp | **P2** | — |
| CL-10 | Báo cáo lớp | Chuyên cần và tiến độ tổng hợp | P1 | 8 |
| CL-11 | Mã mời và yêu cầu tham gia | Tạo/thu hồi mã, duyệt học sinh | P1 | 5 |

### Giáo viên: khóa học

| Mã | Màn hình | Chức năng | Ưu tiên | Lát |
|---|---|---|---|---|
| CO-01 | Danh sách khóa học | Tìm kiếm, phân loại, lọc trạng thái, tạo mới | P0 | 3 |
| CO-02 | Thông tin khóa học | Tên, mô tả, ảnh bìa, mục tiêu, đối tượng, chế độ hiển thị | P0 | 3 |
| CO-03 | Trình biên tập khóa học | Tạo chương, bài học, sắp xếp nội dung | P0 | 3 |
| CO-04 | Trình biên tập bài học | Tải video, PDF (không gắn bài kiểm tra, D-01) | P0 | 3 |
| CO-05 | Xem trước khóa học | Xem bằng giao diện học sinh trước khi xuất bản | P0 | 3 |
| CO-06 | Quản lý gói mở bán | Tạo gói tự học hoặc theo lớp, định giá, thời hạn | P1 | 6 |
| CO-07 | Gắn khóa học vào lớp | Chọn lớp, thiết lập học liệu được phép truy cập | P0 | 4 |
| CO-08 | Học viên khóa học | Xem người tham gia, quyền học và tiến độ | P1 | 7 |
| CO-09 | Đơn đăng ký và thanh toán | Chờ duyệt, xác nhận, từ chối, hoàn tiền | P1 | 6 |
| CO-10 | Báo cáo khóa học | Tỷ lệ hoàn thành, bài học đã xem | P1 | 7 |

### Học sinh

| Mã | Màn hình | Chức năng | Ưu tiên | Lát |
|---|---|---|---|---|
| ST-01 | Danh mục khóa học | Khám phá khóa học được công khai | P1 | 6 |
| ST-02 | Chi tiết khóa học | Giới thiệu, chương trình, gói học và giá; hiển thị quyền hiện có (EX-02) | P1 | 6 |
| ST-03 | Trang học tập | Video, tài liệu, danh sách chương, tiến độ | P0 | 4 |
| ST-04 | Thanh toán/đăng ký | Đăng ký, theo dõi trạng thái đơn | P1 | 6 |
| ST-05 | Nhập mã lớp | Nhập mã, liên kết hồ sơ (bản tối thiểu ở lát 4, đầy đủ ở lát 5) | P0/P1 | 4, 5 |
| ST-06 | Lớp của tôi | Lớp tham gia, lịch, điểm danh của mình | P0 | 4 |
| ST-07 | Khóa học của tôi | Khóa đang có quyền, hạn truy cập, tiếp tục học | P0 | 4 |

### Màn hình bổ sung (spec có luồng nhưng thiếu màn hình)

| Mã | Màn hình | Chức năng | Ưu tiên | Lát |
|---|---|---|---|---|
| AU-01 | Đăng nhập/đăng ký | Đăng ký email (bắt buộc xác minh) kèm **chọn vai trò giáo viên/học sinh, không đổi được sau này**. Google chỉ cho tài khoản học sinh ở MVP vì đăng nhập OAuth không mang theo lựa chọn vai trò | P0 | 1 |
| DB-01 | Tổng quan giáo viên | Thẻ số liệu, lịch tuần, việc cần làm: đơn chờ xác nhận, yêu cầu tham gia chờ duyệt (thay "bài cần chấm" của mockup) | P1 | 8 |
| AD-01 | Nhật ký thao tác | Giáo viên xem workspace mình; quản trị viên qua cổng hỗ trợ | P1 | 8 |

Tổng: 11 CL + 10 CO + 7 ST + 3 bổ sung = **31 màn hình**, trong đó CL-09 hoãn.

## 9. Máy trạng thái

### 9.1 `ORDERS`

```mermaid
stateDiagram-v2
    [*] --> pending_payment: tạo đơn
    pending_payment --> awaiting_verification: có khoản chuyển khớp số tiền
    pending_payment --> needs_review: có khoản chuyển lệch số tiền
    pending_payment --> cancelled: học sinh hủy hoặc quá hạn
    awaiting_verification --> confirmed: giáo viên xác nhận
    awaiting_verification --> rejected: giáo viên từ chối
    needs_review --> confirmed: giáo viên chấp nhận kèm lý do
    needs_review --> rejected: giáo viên từ chối
    confirmed --> partially_refunded: hoàn một phần
    confirmed --> refunded: hoàn toàn phần
    partially_refunded --> refunded: hoàn phần còn lại
    cancelled --> [*]
    rejected --> [*]
    refunded --> [*]
```

- Chỉ `pending_payment` tự hết hạn (`expires_at`, mặc định 72 giờ). Đơn đã có khoản chuyển **không** tự hết hạn.
- `confirmed` chỉ đến được từ `awaiting_verification` hoặc `needs_review`. Gọi xác nhận lại trên đơn `confirmed` trả về kết quả cũ, không tạo thêm gì (BR-03).

### 9.2 Các thực thể khác

| Thực thể | Trạng thái | Chuyển đổi hợp lệ |
|---|---|---|
| `CLASS_MEMBERS` | `active`, `paused`, `removed` | active ↔ paused; active/paused → removed; removed → active (dùng lại **cùng dòng**) |
| `JOIN_REQUESTS` | `pending`, `approved`, `rejected`, `cancelled` | pending → approved/rejected/cancelled; trạng thái cuối không đổi |
| `INVITE_CODES` | `active`, `revoked`, `expired` | active → revoked (giáo viên) hoặc expired (hết hạn/đủ lượt dùng); không quay lại active |
| `COURSE_ACCESS_GRANTS` | `active`, `revoked` (hết hạn tính từ `expires_at`, không lưu trạng thái) | active → revoked; cấp lại = đưa dòng cũ về active hoặc tạo dòng mới, không tạo trùng (BR-01) |
| `COURSES` | `draft`, `published`, `hidden` | draft → published; published ↔ hidden; xóa mềm theo AP-04 |
| `COURSE_OFFERINGS` | `draft`, `on_sale`, `closed` | draft → on_sale → closed; closed → on_sale nếu khóa không `hidden` và lớp chưa lưu trữ |
| `LESSONS` | `draft`, `published`, `hidden` | draft → published (chỉ khi mọi asset video `ready`); published ↔ hidden; xóa mềm (BR-06) |
| `LESSON_ASSETS` | `uploading`, `processing`, `ready`, `failed` | uploading → processing → ready; bất kỳ bước nào → failed; failed không chuyển tiếp, tải lại tạo asset mới |
| `PAYMENTS` | `reported`, `matched`, `mismatch`, `rejected` | reported → matched hoặc mismatch (so `amount_vnd` với giá đơn); matched/mismatch → rejected |

## 10. Quy tắc nghiệp vụ lõi

| Mã | Quy tắc |
|---|---|
| BR-01 | Mọi thao tác cấp, thu hồi quyền đi qua **một** module `/lib/access`. Cấp quyền idempotent nhờ chỉ mục duy nhất (mục 11.3). Không đoạn code nào khác ghi vào `COURSE_ACCESS_GRANTS`. |
| BR-02 | Kiểm tra quyền xem luôn thực hiện ở server (AP-01, AP-10). Ẩn nút ở giao diện không được coi là kiểm soát. |
| BR-03 | **Xác nhận đơn** là một transaction: (1) khóa dòng đơn `FOR UPDATE`; (2) nếu đã `confirmed`, trả kết quả cũ; (3) nếu trạng thái không phải `awaiting_verification` hoặc `needs_review`, báo lỗi; (4) với gói `class_bound`: khóa dòng lớp, nếu học sinh chưa là thành viên `active` và số thành viên `active` đã bằng `capacity` thì lỗi `CLASS_FULL`, đơn giữ nguyên; (5) tạo/kích hoạt `CLASS_MEMBERS` (cùng dòng nếu đã có); (6) cấp grant `source = purchase`; (7) cập nhật đơn và khoản thanh toán; (8) ghi `AUDIT_LOGS`. Lỗi ở bước nào thì rollback toàn bộ. |
| BR-04 | Mỗi học sinh có tối đa **một đơn mở** (`pending_payment`, `awaiting_verification`, `needs_review`) cho mỗi gói (chỉ mục duy nhất từng phần). Học sinh đã có grant hiệu lực từ **chính gói đó** thì không tạo đơn mới (EX-01). |
| BR-05 | Đơn mới cho gói `class_bound` bị chặn khi số thành viên `active` đã bằng `capacity`. Học sinh đã là thành viên `active` không chiếm thêm chỗ khi mua (EX-07). Sĩ số được kiểm bằng trigger trên `CLASS_MEMBERS` (khóa dòng lớp), nên áp dụng cho **mọi** đường vào lớp: mua, nhập mã, duyệt yêu cầu, giáo viên thêm tay. |
| BR-06 | **Xóa mềm** (`deleted_at`) cho khóa học, bài học, lớp. Bài học có dòng `LESSON_PROGRESS` thì giao diện mặc định đề xuất "Ẩn"; xóa phải xác nhận kèm số học sinh bị ảnh hưởng. Tiến độ cũ được giữ; tỷ lệ hoàn thành tính theo các bài `published` còn lại. |
| BR-07 | `ORDERS.price_vnd` là giá chụp lúc tạo đơn; đổi giá gói chỉ áp dụng cho đơn tạo sau (EX-08). Tiền lưu số nguyên đồng (`bigint`), không dùng số thực. |
| BR-08 | **Cổng hỗ trợ quản trị:** quản trị viên không đọc dữ liệu tenant trực tiếp. Mỗi phiên hỗ trợ phải nhập lý do; mọi truy cập ghi `AUDIT_LOGS` (`actor_role = admin`). |
| BR-09 | **Mã mời:** 8 ký tự bảng Crockford base32 (bỏ ký tự dễ nhầm), tức 32^8 = 1.099.511.627.776 khả năng. Giới hạn thử mã: 7 lần/15 phút/tài khoản, vượt thì khóa tạm. Thu hồi mã không ảnh hưởng thành viên đã vào (EX-15). |
| BR-10 | **Thời gian xem video:** player gửi đoạn `[start_sec, end_sec]` định kỳ; server kiểm `0 ≤ start < end ≤ duration` và độ dài đoạn hợp lý. `watched_sec_unique` = tổng độ dài **hợp** các đoạn của (học sinh, bài). Hoàn thành khi `watched_sec_unique ≥ 0,92 × duration`. Vị trí xem dở = đoạn mới nhất theo thời gian server. |
| BR-11 | **Nhập Excel:** xem trước toàn bộ trước khi ghi; loại trùng theo email (không phân biệt hoa thường) và `student_code`; báo lỗi từng dòng; ghi trong một transaction hoặc theo lô có báo cáo kết quả. Cột bắt buộc: họ tên. Tùy chọn: email, SĐT, mã học sinh. |
| BR-12 | **Nhật ký thao tác** ghi bắt buộc cho: xác nhận/từ chối/hủy đơn, hoàn tiền, cấp/thu hồi quyền thủ công, thu hồi mã mời, duyệt yêu cầu tham gia, xóa/ẩn bài học, đổi giá, xuất dữ liệu học sinh, truy cập hỗ trợ của quản trị viên. Bảng chỉ thêm, không sửa, không xóa. |

## 11. ERD v2

### 11.1 Sơ đồ

Quy ước: mọi bảng trừ `USERS` có `workspace_id` (FK → `WORKSPACES`). Sơ đồ chỉ vẽ đường nối `WORKSPACES` tới 4 bảng gốc cho gọn; các bảng còn lại mang cùng cột.

```mermaid
erDiagram
    USERS ||--o| WORKSPACES : owns
    USERS |o--o{ STUDENTS : linked
    USERS ||--o{ COURSES : creates
    USERS ||--o{ JOIN_REQUESTS : submits
    USERS |o--o{ AUDIT_LOGS : acts
    WORKSPACES ||--o{ STUDENTS : has
    WORKSPACES ||--o{ CLASSES : has
    WORKSPACES ||--o{ COURSES : has
    WORKSPACES |o--o{ AUDIT_LOGS : scopes

    CLASSES ||--o{ CLASS_MEMBERS : contains
    STUDENTS ||--o{ CLASS_MEMBERS : joins
    CLASSES ||--o{ INVITE_CODES : issues
    CLASSES ||--o{ JOIN_REQUESTS : receives
    INVITE_CODES |o--o{ JOIN_REQUESTS : via
    STUDENTS |o--o{ JOIN_REQUESTS : matched_to
    CLASSES ||--o{ CLASS_SESSIONS : schedules
    CLASS_SESSIONS ||--o{ ATTENDANCE : records
    STUDENTS ||--o{ ATTENDANCE : has

    COURSES ||--o{ COURSE_SECTIONS : contains
    COURSE_SECTIONS ||--o{ LESSONS : contains
    LESSONS ||--o{ LESSON_ASSETS : has
    CLASSES ||--o{ CLASS_COURSES : uses
    COURSES ||--o{ CLASS_COURSES : shared_with

    COURSES ||--o{ COURSE_OFFERINGS : sells_as
    CLASSES |o--o{ COURSE_OFFERINGS : linked_cohort
    COURSE_OFFERINGS ||--o{ ORDERS : purchased_as
    STUDENTS ||--o{ ORDERS : places
    ORDERS ||--o{ PAYMENTS : paid_by
    ORDERS ||--o{ REFUNDS : refunded_by

    STUDENTS ||--o{ COURSE_ACCESS_GRANTS : receives
    COURSES ||--o{ COURSE_ACCESS_GRANTS : grants_access
    ORDERS |o--o{ COURSE_ACCESS_GRANTS : issues
    CLASSES |o--o{ COURSE_ACCESS_GRANTS : derives

    STUDENTS ||--o{ LESSON_PROGRESS : owns
    LESSONS ||--o{ LESSON_PROGRESS : tracks
    LESSON_ASSETS ||--o{ VIDEO_WATCH_SEGMENTS : watched_in
    STUDENTS ||--o{ VIDEO_WATCH_SEGMENTS : produces

    USERS {
        uuid id PK "trùng auth.users.id"
        text email UK
        text full_name
        text phone
        text platform_role "user, admin"
        text account_type "teacher, student, chọn lúc đăng ký"
        timestamptz created_at
    }
    WORKSPACES {
        uuid id PK
        uuid owner_user_id FK, UK
        text name
        text slug UK
        timestamptz created_at
    }
    STUDENTS {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK "null khi chưa liên kết"
        text full_name
        text email
        text phone
        text student_code
        text status "active, archived"
        timestamptz created_at
    }
    CLASSES {
        uuid id PK
        uuid workspace_id FK
        text name
        text description
        int capacity "null là không giới hạn"
        text join_mode "auto, approval"
        text status "active, archived"
        timestamptz archived_at
        timestamptz deleted_at
    }
    CLASS_MEMBERS {
        uuid id PK
        uuid workspace_id FK
        uuid class_id FK
        uuid student_id FK
        text status "active, paused, removed"
        text source "teacher, excel, code, purchase"
        timestamptz joined_at
        timestamptz removed_at
    }
    INVITE_CODES {
        uuid id PK
        uuid workspace_id FK
        uuid class_id FK
        text code UK
        text status "active, revoked, expired"
        timestamptz expires_at
        int max_uses "null là không giới hạn"
        int used_count
        uuid created_by FK
        timestamptz revoked_at
    }
    JOIN_REQUESTS {
        uuid id PK
        uuid workspace_id FK
        uuid class_id FK
        uuid invite_code_id FK
        uuid user_id FK
        uuid matched_student_id FK "gợi ý khớp hồ sơ"
        text match_basis "email, phone, none"
        text status "pending, approved, rejected, cancelled"
        uuid decided_by FK
        timestamptz decided_at
        timestamptz created_at
    }
    CLASS_SESSIONS {
        uuid id PK
        uuid workspace_id FK
        uuid class_id FK
        text title
        timestamptz starts_at
        timestamptz ends_at
        text status "scheduled, held, cancelled"
    }
    ATTENDANCE {
        uuid id PK
        uuid workspace_id FK
        uuid session_id FK
        uuid student_id FK
        text status "present, absent, late, excused"
        text note
        uuid marked_by FK
        timestamptz marked_at
    }
    COURSES {
        uuid id PK
        uuid workspace_id FK
        uuid created_by FK
        text title
        text description
        text cover_url
        text status "draft, published, hidden"
        timestamptz deleted_at
    }
    COURSE_SECTIONS {
        uuid id PK
        uuid workspace_id FK
        uuid course_id FK
        text title
        int position
    }
    LESSONS {
        uuid id PK
        uuid workspace_id FK
        uuid course_id FK
        uuid section_id FK
        text title
        int position
        text status "draft, published, hidden"
        timestamptz deleted_at
    }
    LESSON_ASSETS {
        uuid id PK
        uuid workspace_id FK
        uuid lesson_id FK
        text kind "video, pdf, file"
        text storage_key
        text provider_asset_id
        text status "uploading, processing, ready, failed"
        int duration_sec
        bigint size_bytes
        timestamptz created_at
    }
    CLASS_COURSES {
        uuid id PK
        uuid workspace_id FK
        uuid class_id FK
        uuid course_id FK
        text status "active, removed"
        timestamptz assigned_at
    }
    COURSE_OFFERINGS {
        uuid id PK
        uuid workspace_id FK
        uuid course_id FK
        uuid class_id FK "null nếu gói tự học"
        text kind "self_paced, class_bound"
        text title
        bigint price_vnd
        int access_days "null là vĩnh viễn"
        text status "draft, on_sale, closed"
        timestamptz sale_starts_at
        timestamptz sale_ends_at
    }
    ORDERS {
        uuid id PK
        uuid workspace_id FK
        uuid offering_id FK
        uuid student_id FK
        uuid buyer_user_id FK
        bigint price_vnd "chụp lúc tạo đơn"
        text status "pending_payment, awaiting_verification, needs_review, confirmed, rejected, cancelled, partially_refunded, refunded"
        text transfer_code UK
        timestamptz expires_at
        timestamptz confirmed_at
        uuid confirmed_by FK
        timestamptz created_at
    }
    PAYMENTS {
        uuid id PK
        uuid workspace_id FK
        uuid order_id FK
        bigint amount_vnd
        text method "bank_transfer"
        text bank_ref
        text proof_url
        text status "reported, matched, mismatch, rejected"
        uuid reported_by FK
        uuid verified_by FK
        timestamptz verified_at
    }
    REFUNDS {
        uuid id PK
        uuid workspace_id FK
        uuid order_id FK
        uuid payment_id FK
        bigint amount_vnd
        boolean revoke_access
        text reason
        uuid created_by FK
        timestamptz created_at
    }
    COURSE_ACCESS_GRANTS {
        uuid id PK
        uuid workspace_id FK
        uuid student_id FK
        uuid course_id FK
        text source "purchase, class, manual"
        uuid order_id FK "khi source là purchase"
        uuid class_id FK "khi source là class"
        text status "active, revoked"
        timestamptz granted_at
        timestamptz expires_at "null là vĩnh viễn"
        timestamptz revoked_at
        text revoke_reason "refund, left_class, manual, course_unassigned"
    }
    LESSON_PROGRESS {
        uuid id PK
        uuid workspace_id FK
        uuid student_id FK
        uuid lesson_id FK
        text status "not_started, in_progress, completed"
        int watched_sec_unique
        int last_position_sec
        timestamptz completed_at
    }
    VIDEO_WATCH_SEGMENTS {
        uuid id PK
        uuid workspace_id FK
        uuid student_id FK
        uuid lesson_id FK
        uuid asset_id FK
        int start_sec
        int end_sec
        text device_id
        timestamptz created_at
    }
    AUDIT_LOGS {
        uuid id PK
        uuid workspace_id FK "null với sự kiện nền tảng"
        uuid actor_user_id FK
        text actor_role "teacher, student, admin, system"
        text action
        text entity_type
        uuid entity_id
        text reason
        jsonb diff
        timestamptz created_at
    }
```

### 11.2 Thay đổi so với ERD v1

| Loại | Nội dung | Lý do |
|---|---|---|
| Bảng mới | `WORKSPACES` | Mô hình tenant (D-03) |
| Bảng mới | `INVITE_CODES`, `JOIN_REQUESTS` | CL-11, ST-05, EX-15 |
| Bảng mới | `PAYMENTS`, `REFUNDS` | Tách khỏi `ORDERS`: EX-03, EX-04, EX-12; một đơn có thể có nhiều khoản chuyển và nhiều lần hoàn |
| Bảng mới | `LESSON_ASSETS` | Video, PDF; trạng thái tải lên (EX-13) |
| Bảng mới | `VIDEO_WATCH_SEGMENTS` | Nhóm "Theo dõi học tập"; EX-14 |
| Bảng mới | `AUDIT_LOGS` | Nhóm "Kiểm soát": lịch sử thao tác và thay đổi quyền |
| Cột mới | `USERS.account_type`; `STUDENTS.workspace_id`; `CLASSES.capacity, join_mode`; `CLASS_MEMBERS.source`; `COURSE_OFFERINGS.access_days`; `ORDERS.price_vnd, transfer_code, expires_at`; `LESSONS.course_id, status`; `COURSE_ACCESS_GRANTS.source, order_id, class_id, expires_at, revoke_reason` | D-06, AP-01 đến AP-08, BR-03 đến BR-07 |
| Bỏ | Quan hệ `USERS owns CLASSES` | Thay bằng `USERS owns WORKSPACES`, `WORKSPACES has CLASSES` |

Tổng: 14 bảng v1 + 8 bảng mới = **22 bảng**, cộng bảng vận hành `invite_attempts` (đếm lần nhập mã sai, BR-09) không thuộc mô hình nghiệp vụ.

### 11.3 Ràng buộc không vẽ được trong sơ đồ

| Bảng | Ràng buộc |
|---|---|
| `STUDENTS` | Duy nhất `(workspace_id, user_id)` khi `user_id` không null; duy nhất `(workspace_id, student_code)` khi không null |
| `CLASS_MEMBERS` | Duy nhất `(class_id, student_id)` |
| `INVITE_CODES` | `code` duy nhất toàn hệ thống |
| `JOIN_REQUESTS` | Duy nhất `(class_id, user_id)` khi `status = pending` |
| `ATTENDANCE` | Duy nhất `(session_id, student_id)` |
| `CLASS_COURSES` | Duy nhất `(class_id, course_id)` khi `status = active` |
| `ORDERS` | `transfer_code` duy nhất; duy nhất `(student_id, offering_id)` khi `status` thuộc nhóm đơn mở (BR-04) |
| `PAYMENTS` | Duy nhất `(workspace_id, bank_ref)` khi `bank_ref` không null (một giao dịch ngân hàng không dùng cho hai đơn) |
| `REFUNDS` | Tổng `amount_vnd` các lần hoàn của một đơn không vượt tổng khoản chuyển đã `matched` (kiểm trong transaction) |
| `COURSE_ACCESS_GRANTS` | Chỉ mục biểu thức duy nhất `(student_id, course_id, source, coalesce(order_id, class_id, uuid_nil))`. CHECK: `purchase` ⇒ `order_id` không null; `class` ⇒ `class_id` không null; `manual` ⇒ cả hai null |
| `COURSE_OFFERINGS` | CHECK: `kind = class_bound` ⇔ `class_id` không null; `price_vnd ≥ 0` |
| `LESSON_PROGRESS` | Duy nhất `(student_id, lesson_id)` |
| `VIDEO_WATCH_SEGMENTS` | CHECK `0 ≤ start_sec < end_sec` |
| Mọi bảng tenant | Khóa ngoại kép `(workspace_id, id)` tới bảng cha để cấm trỏ chéo workspace |
| `AUDIT_LOGS` | Chỉ cấp quyền INSERT/SELECT; không UPDATE, không DELETE |

## 12. Ràng buộc kỹ thuật (đưa vào `CLAUDE.md`)

| Hạng mục | Quyết định |
|---|---|
| Frontend | Next.js App Router, TypeScript strict, Tailwind, shadcn/ui |
| Backend | Supabase: Postgres, Auth, Storage, RLS bật trên **mọi** bảng |
| Migration | Mọi thay đổi schema qua migration, không sửa tay trên dashboard |
| Validate | Zod ở server cho mọi input |
| Test | Vitest cho logic, Playwright cho AC và EX |
| Định danh | `uuid` cho khóa chính; thời gian `timestamptz`, hiển thị theo `Asia/Ho_Chi_Minh` |
| Tiền | `bigint` VND, không số thực |
| Ngôn ngữ giao diện | Tiếng Việt |
| Cấp quyền | Chỉ qua `/lib/access` (BR-01) |
| Thanh toán MVP | Chuyển khoản thủ công: mỗi đơn có `transfer_code` duy nhất; giáo viên xác nhận. Đối soát tự động là P2 |
| Video | Dịch vụ video có signed URL; cấp URL sau khi kiểm AP-01. **Chưa chọn nhà cung cấp** (Q-01) |
| Bí mật | Biến môi trường, `.env*` trong `.gitignore`, không đưa khóa service role ra client |

## 13. Tiêu chí nghiệm thu

Mỗi tiêu chí viết thành một test E2E (Playwright).

| Mã | Tiêu chí | Ghi chú |
|---|---|---|
| AC-01 | Giáo viên tạo lớp và thêm học sinh thủ công thành công | |
| AC-02 | Học sinh nhập mã lớp hợp lệ và tham gia đúng lớp | Theo bảng liên kết mục 3 |
| AC-03 | Hệ thống ngăn học sinh tham gia trùng | `UNIQUE (class_id, student_id)` và `JOIN_REQUESTS` |
| AC-04 | Giáo viên tạo khóa học gồm chương, video và tài liệu | **Đã sửa theo D-01:** bỏ "bài kiểm tra" |
| AC-05 | Một khóa học được dùng cho hai lớp khác nhau | |
| AC-06 | Giáo viên mở bán đồng thời gói tự học và gói học theo lớp | |
| AC-07 | Học sinh mua gói tự học và được truy cập mà không cần tham gia lớp | |
| AC-08 | Học sinh mua gói theo lớp và được thêm vào đúng lớp sau khi xác nhận thanh toán | |
| AC-09 | Học sinh chưa được cấp quyền không thể xem video trả phí | Kiểm cả gọi trực tiếp endpoint, không chỉ giao diện |
| AC-10 | Giáo viên xem được tiến độ bài học và chuyên cần riêng biệt | |
| AC-11 | Việc lưu trữ lớp không làm mất lịch sử điểm danh và tiến độ | **Đã sửa theo D-01:** "lịch sử kiểm tra" thành "điểm danh và tiến độ" |
| AC-12 | Hệ thống xử lý đúng khi đơn hàng trùng hoặc lớp đầy | Gắn với EX-05, EX-06 |

## 14. Ca kiểm thử

### 14.1 Dữ liệu mẫu dùng chung

- Giáo viên **GV-1**, workspace **W1**.
- Lớp **L1**, `capacity = 37`. Khóa **C1**.
- Gói **O1** (tự học, 349.000 ₫, `access_days` null). Gói **O2** (theo lớp L1, 497.000 ₫, `access_days` null).
- Học sinh **HS-A**, **HS-B**.

### 14.2 Ngoại lệ (EX-01 đến EX-15)

| Mã | Given | When | Then |
|---|---|---|---|
| EX-01 Mua lại gói đang sở hữu | HS-A có grant `active` cho C1 từ đơn `confirmed` của O1 | HS-A bấm mua O1 ở ST-02 | Hiển thị "Bạn đã đăng ký gói này"; không tạo `ORDERS` mới; số đơn của HS-A cho O1 vẫn là 1 |
| EX-02 Mua gói khác của cùng khóa | HS-A có grant vĩnh viễn C1 từ O1 | HS-A mở O2 ở ST-02 | Trước nút mua hiển thị quyền hiện có (nguồn, hạn) và điều kiện O2 (vào lớp L1, 497.000 ₫). Cho phép tạo đơn; sau khi xác nhận có thêm grant `purchase` của đơn mới, grant cũ giữ nguyên |
| EX-03 Đã chuyển khoản, chưa xác nhận | Đơn O2 của HS-A ở `awaiting_verification` | HS-A mở bài học C1 ở ST-03 | Bị từ chối (chưa có quyền); không có grant; không có `CLASS_MEMBERS` mới |
| EX-04 Chuyển sai số tiền | Đơn O2 giá 497.000 ₫; có `PAYMENTS` 479.000 ₫ | Hệ thống ghi nhận khoản chuyển | Khoản chuyển `mismatch`, đơn sang `needs_review`; nút "Xác nhận" tiêu chuẩn bị khóa; giáo viên chỉ có thể chấp nhận kèm lý do hoặc từ chối; không tự cấp quyền |
| EX-05 Xác nhận hai lần | Đơn O2 ở `awaiting_verification` | Hai yêu cầu xác nhận đến đồng thời | Đúng 1 grant, 1 dòng `CLASS_MEMBERS`, 1 bản ghi audit `order.confirm`; cả hai yêu cầu trả kết quả thành công như nhau |
| EX-06 Gói theo lớp hết chỗ | (a) L1 có 37 thành viên `active`. (b) HS-B có đơn O2 `awaiting_verification` tạo trước khi lớp đầy | (a) HS-B mở O2. (b) Giáo viên xác nhận đơn của HS-B khi L1 vẫn 37 thành viên | (a) Nút mua khóa, hiển thị "Lớp đã đủ chỗ"; API tạo đơn trả `CLASS_FULL`. (b) Xác nhận thất bại `CLASS_FULL`; đơn giữ nguyên `awaiting_verification`; không thêm thành viên; số thành viên không vượt 37 |
| EX-07 Đã thuộc lớp, mua gói theo lớp | HS-A là thành viên `active` của L1 (giáo viên thêm tay) | HS-A mua O2, giáo viên xác nhận | Vẫn đúng 1 dòng `CLASS_MEMBERS (L1, HS-A)`; thêm grant `purchase`; số thành viên không tăng; hợp lệ kể cả khi L1 đang đầy |
| EX-08 Giáo viên đổi giá | HS-A có đơn O1 `pending_payment` giá 349.000 ₫ | GV-1 đổi giá O1 thành 389.000 ₫ | Đơn của HS-A vẫn 349.000 ₫; đơn tạo sau là 389.000 ₫; đơn đã `confirmed` không đổi |
| EX-09 Giáo viên ẩn khóa học | C1 `published`; HS-A có grant hiệu lực; HS-B chưa mua | GV-1 chuyển C1 sang `hidden` | HS-A vẫn xem được. HS-B không thấy C1 ở ST-01; mở trực tiếp ST-02 trả 404; tạo đơn trả `COURSE_NOT_AVAILABLE` |
| EX-10 Xóa bài học khi học sinh đang học | Bài Ls-3 có 12 học sinh với `LESSON_PROGRESS` | GV-1 chọn xóa Ls-3 | Hộp thoại cảnh báo "12 học sinh có tiến độ" và đề xuất Ẩn làm mặc định. Nếu vẫn xóa: xóa mềm, giữ dòng tiến độ, tỷ lệ hoàn thành tính lại theo bài còn `published`; học sinh đang mở bài thấy thông báo bài không còn khả dụng, không phải lỗi trắng |
| EX-11 Đã mua nhưng bị xóa khỏi lớp | HS-A là thành viên L1, có đơn O2 `confirmed` (grant `purchase`) và grant `class` | GV-1 xóa HS-A khỏi L1 | `CLASS_MEMBERS` chuyển `removed`; grant `class` của L1 bị `revoked` (`left_class`); grant `purchase` vẫn `active`; giáo viên thấy cảnh báo "học sinh đã thanh toán 497.000 ₫"; lịch sử điểm danh giữ nguyên |
| EX-12 Hoàn tiền | Đơn O2 `confirmed`, khoản chuyển 497.000 ₫ | (a) GV-1 ghi hoàn 497.000 ₫ với `revoke_access = true`. (b) Làm lại với hoàn 148.000 ₫, `revoke_access = false` | (a) Đơn `refunded`; 1 dòng `REFUNDS`; grant của đơn `revoked` (`refund`); HS-A mở bài bị từ chối; có audit. (b) Đơn `partially_refunded`; grant giữ nguyên; tổng hoàn không vượt 497.000 ₫ |
| EX-13 Tải video thất bại | Bài Ls-5 đang `draft` | Tải lên bị lỗi giữa chừng | Asset `failed`; Ls-5 giữ `draft` và nút "Xuất bản" bị khóa; giáo viên bấm "Tải lại" tạo asset mới; không bao giờ có bài `published` thiếu video `ready` |
| EX-14 Xem trên nhiều thiết bị | Bài Ls-1 dài 1.254 giây | Thiết bị 1 báo đoạn 0 đến 617 giây; thiết bị 2 đồng thời báo đoạn 301 đến 893 giây | Lưu cả hai đoạn; `watched_sec_unique = 893` (không phải 1.209); vị trí xem dở theo đoạn mới nhất; không cộng trùng |
| EX-15 Mã mời bị lộ | L1 có mã `K7M2QX9P` ở `active`; một yêu cầu `pending` đã tạo từ mã đó | GV-1 thu hồi mã và tạo mã mới | Mã cũ `revoked`; nhập mã cũ báo "mã không hợp lệ" và không tạo `JOIN_REQUESTS`; thành viên đã vào giữ nguyên; yêu cầu `pending` cũ hiển thị cờ "từ mã đã thu hồi" để giáo viên quyết định; có audit |

### 14.3 Kiểm thử bảo mật bắt buộc (RLS)

| Mã | Kiểm tra |
|---|---|
| SEC-01 | GV-1 không đọc được bất kỳ dòng nào của workspace khác, trên **mọi** bảng tenant |
| SEC-02 | HS-A không đọc được `ATTENDANCE`, `LESSON_PROGRESS`, `ORDERS` của HS-B |
| SEC-03 | HS-A không đọc được danh sách học sinh khác trong lớp (chỉ thông tin lớp theo mục 6) |
| SEC-04 | Học sinh không tự ghi được vào `COURSE_ACCESS_GRANTS`, `ORDERS.status`, `PAYMENTS.status` |
| SEC-05 | Người chưa đăng nhập và học sinh chưa có grant không lấy được signed URL video (AC-09) |
| SEC-06 | Không ai (kể cả chủ workspace) sửa hoặc xóa được `AUDIT_LOGS` |
| SEC-07 | Không tạo được khóa ngoại trỏ chéo workspace (khóa kép, mục 11.3) |

## 15. Lộ trình lát cắt

Mỗi lát đi qua chu trình plan, code, test tay, review diff, commit. Lát 4 là mốc quan trọng nhất: lớp, khóa học và quyền xem đã chạy thật.

| Lát | Nội dung | Màn hình | Ưu tiên |
|---|---|---|---|
| 1 | Auth, workspace, RLS nền, `AUDIT_LOGS` | AU-01 | P0 |
| 2 | Lớp, học sinh thủ công, thành viên | CL-01 đến CL-05 | P0 |
| 3 | Khóa học: chương, bài, học liệu, xem trước | CO-01 đến CO-05 | P0 |
| 4 | Gắn khóa vào lớp, `/lib/access`, trang học có signed URL, nhập mã lớp bản tối thiểu (`auto`) | CO-07, CL-08, ST-03, ST-05, ST-06, ST-07 | P0 |
| 5 | Mã mời đầy đủ (thu hồi), duyệt yêu cầu, nhập Excel | CL-11, CL-04 (Excel), ST-05 | P1 |
| 6 | Gói bán, đơn hàng, thanh toán, hoàn tiền | CO-06, CO-09, ST-01, ST-02, ST-04 | P1 |
| 7 | Lịch học, điểm danh, tiến độ video | CL-06, CL-07, CO-08, CO-10 | P1 |
| 8 | Báo cáo lớp, tổng quan, nhật ký thao tác | CL-10, DB-01, AD-01 | P1 |

So với kế hoạch trước: lát 4 gồm nhập mã lớp tối thiểu để học sinh có tài khoản liên kết được hồ sơ và kiểm thử quyền xem; nhập Excel chuyển sang lát 5.

## 16. Câu hỏi mở

| Mã | Câu hỏi | Cần trước |
|---|---|---|
| Q-01 | Chọn nhà cung cấp video: kiểm tra giá, giới hạn dung lượng/băng thông, signed URL, watermark hiện hành | Lát 4 |
| Q-02 | Mẫu file Excel nhập học sinh: cột nào bắt buộc, xử lý ký tự tiếng Việt và định dạng SĐT | Lát 5 |
| Q-03 | Cách hiển thị thông tin nhận chuyển khoản: nhập tay hay sinh mã QR VietQR từ thông tin tài khoản (kiểm tra đặc tả hiện hành) | Lát 6 |
| Q-04 | Văn bản chính sách hoàn tiền/truy cập hiển thị cho học sinh: giáo viên tự soạn hay dùng mẫu hệ thống | Lát 6 |
| Q-05 | Nghĩa vụ bảo vệ dữ liệu cá nhân khi học sinh dưới 18 tuổi (quy định pháp luật Việt Nam hiện hành): cần xác minh trước khi ra mắt | Trước khi có người dùng thật |

## 17. Lịch sử thay đổi

| Phiên bản | Ngày | Thay đổi |
|---|---|---|
| 0.5 | 15/11/2026 | D-07: tài khoản giáo viên không đóng vai học sinh (không mua khóa, không nhập mã lớp, không có hồ sơ `STUDENTS`); mã lỗi `TEACHER_CANNOT_BE_STUDENT` |
| 0.4 | 15/11/2026 | D-06: vai trò gán lúc tạo tài khoản (`USERS.account_type`), chỉ giáo viên tạo được workspace; AU-01 chọn vai trò khi đăng ký; thêm hàng "Tạo workspace" vào ma trận phân quyền |
| 0.3 | 14/11/2026 | Theo bản cài đặt SQL: AP-06 thêm việc rút học sinh khỏi lớp khi hoàn tiền gói theo lớp; BR-05 áp dụng cho mọi đường vào lớp; thêm bảng vận hành `invite_attempts` (BR-09); `record_payment` chỉ từ `pending_payment`; người từng bị xóa khỏi lớp phải được duyệt lại khi nhập mã; bài học cần ít nhất một học liệu `ready` mới xuất bản được |
| 0.2 | 14/11/2026 | Chốt D-01 đến D-05; ERD v2 (22 bảng); thêm 6 màn hình (ST-05, ST-06, ST-07, AU-01, DB-01, AD-01); thêm AP-01 đến AP-10, BR-01 đến BR-12, SEC-01 đến SEC-07; sửa AC-04, AC-11; 15 ngoại lệ thành ca kiểm thử |
| 0.1 | — | Bản nghiên cứu ban đầu: mockup, ERD v1, ma trận phân quyền, 25 màn hình, 15 ngoại lệ |
