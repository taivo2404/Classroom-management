# ClassHub

Website quản lý lớp học cho giáo viên. Yêu cầu và quyết định thiết kế nằm ở `PRD.md`; quy tắc cho AI ở `CLAUDE.md`.

## Chạy cục bộ

```bash
npm install
supabase start                      # cần Docker; in ra URL và khóa
cp .env.example .env.local          # điền NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY từ `supabase status`
npm run dev                         # http://localhost:3000
```

Supabase local giữ email xác nhận trong [Mailpit](http://127.0.0.1:54324). Mở thư mới nhất rồi nhập mã 6 chữ số trên trang **Kiểm tra email**.

## Chạy trong GitHub Codespaces

Trong Terminal của Codespaces, dùng Node.js 22 trở lên và chạy:

```bash
npm ci
npx supabase start
npm run dev:codespaces
```

Trong tab **Ports**, mở cổng **3000** cho ClassHub và chuyển tiếp cổng **54324** cho Mailpit. Giữ cả hai cổng ở chế độ **Private**. Lệnh `dev:codespaces` lấy cấu hình từ Supabase local và gắn link Mailpit trên trang **Kiểm tra email**. Thư xác nhận xuất hiện trong Mailpit. Nhập mã 6 chữ số của thư mới nhất để kích hoạt tài khoản.

Nếu Supabase đã chạy trước khi cập nhật mẫu email, chạy `npx supabase stop` rồi `npx supabase start` để nạp mẫu mới. Chọn **Gửi lại mã** nếu đã đăng ký trước đó; dùng cùng địa chỉ email để xác nhận tài khoản đã tạo.

Nếu Next.js báo `Invalid Server Actions request` khi gửi biểu mẫu, dừng Next.js rồi chạy `npm run dev:codespaces -- https://ten-codespace-3000.app.github.dev` với URL sao chép từ tab **Ports**. Terminal sẽ hiển thị địa chỉ được phép gửi biểu mẫu.

Codespaces không lưu cache biên dịch Turbopack giữa các lần chạy dev để tiết kiệm dung lượng. Lần tải đầu sau khi khởi động có thể chậm hơn. Nếu gặp cảnh báo gần đầy ổ đĩa, dừng Next.js bằng **Ctrl+C** rồi chạy trong thư mục dự án:

```bash
rm -rf -- .next/dev
df -h .
npm run dev:codespaces
```

`.next/dev` chứa tệp biên dịch được Next.js tạo lại. Nếu dung lượng vẫn thấp, dùng `docker system df` để xem Docker đang dùng bao nhiêu. Giữ các Docker volume của Supabase để bảo toàn cơ sở dữ liệu và học liệu.

## Kiểm tra

```bash
npm run check        # lint + typecheck + Vitest
supabase test db     # pgTAP (357 kiểm tra): RLS, quyền, ngoại lệ EX-01..EX-15
```

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `src/app` | Trang và route handler |
| `src/actions` | Server Actions |
| `src/server` | Truy cập dữ liệu, phiên đăng nhập, nghiệp vụ |
| `src/lib` | Hàm thuần, validation Zod, client Supabase |
| `supabase/migrations` | Schema, RLS, hàm nghiệp vụ và Storage |
| `supabase/tests` | Test pgTAP (`supabase test db`) |
| `tools/db-tests` | Mã nguồn test DB, mock cho Postgres thường, kiểm tra đồng thời |

## Luồng đã có (lát 1)

1. `/signup`: chọn vai trò giáo viên/học sinh (không đổi được), email, mật khẩu. Email xác nhận được gửi.
2. `/auth/callback`: đổi mã xác nhận lấy phiên.
3. `/`: điều hướng theo vai trò. Giáo viên chưa có workspace vào `/onboarding`, đã có vào `/teacher`; học sinh vào `/student`.

## Quản lý lớp và học sinh (lát 2)

Từ `/teacher`, mở **Quản lý lớp** để tìm, tạo, sửa hoặc lưu trữ lớp. Trang lớp hiển thị sĩ số, lịch sắp tới và các thay đổi thành viên gần đây.

Trong **Quản lý học sinh**, tìm hồ sơ có sẵn hoặc tạo hồ sơ mới rồi chọn **Thêm vào lớp**. Có thể tạm dừng, cho rời lớp hoặc ghi danh lại từ danh sách. Trang chi tiết hiện thông tin hồ sơ, lần tham gia gần nhất, chuyên cần trong lớp và tiến độ bài học trong workspace khi có dữ liệu.

## Quản lý khóa học (lát 3)

Áp dụng migration `20261114000600_course_editor.sql` để thêm thông tin khóa học và bucket riêng `lesson-media`.
Từ trang giáo viên, vào **Quản lý khóa học** để tạo khóa, thêm chương và bài. Nhập số thứ tự nhỏ hơn để đưa nội dung lên trước.

Mỗi tệp MP4, WebM hoặc PDF được giới hạn ở 50 MB. Nếu tải thất bại, chọn **Bỏ qua tệp** rồi tải lại. Bài chỉ xuất bản khi có học liệu sẵn sàng và đã xử lý các tệp chưa hoàn tất. **Xem trước khóa học** dùng URL tạm thời để mở học liệu bằng phiên giáo viên.

## Các luồng lớp, bán khóa và báo cáo (lát 4–8)

Áp dụng các migration đến `20261114001200_catalog_availability.sql` trước khi chạy bản mới. Với Supabase local đã có dữ liệu, chạy `npx supabase migration up --local` để áp dụng migration còn thiếu.

- **Giáo viên:** trang lớp có học liệu, mã mời, duyệt yêu cầu, nhập Excel, lịch, điểm danh và báo cáo. Trang khóa có quyền học, tiến độ, gói mở bán và thông tin chuyển khoản. Đơn và nhật ký có lối vào từ trang tổng quan.
- **Học sinh:** dùng mã lớp hoặc đăng ký gói để có quyền học, xem các lớp và khóa của mình, theo dõi đơn và báo chuyển khoản.
- **Hỗ trợ:** tài khoản có `platform_role = admin` mở `/support`, nhập mã workspace và lý do để đọc nhật ký trong 15 phút. Mở phiên được ghi vào nhật ký.
- **Học liệu học sinh:** cấp cho máy chủ một JWT Supabase được ký bằng khóa tin cậy của dự án, claim `role=classhub_media_signer` và thời hạn hữu hạn. Đặt JWT vào `CLASSHUB_STORAGE_SIGNER_JWT` trong môi trường chạy, rồi luân chuyển trước khi hết hạn. JWT chỉ cấp quyền ký tệp trong bucket riêng. Máy chủ kiểm quyền học theo phiên học sinh trước mỗi lần cấp URL 120 giây.
- **Excel:** trang đầu của tệp `.xlsx` tối đa 5 MB, từ 1 đến 200 dòng dữ liệu. Dùng các tiêu đề Họ tên, Email, SĐT, Mã học sinh. Định dạng SĐT và mã dưới dạng văn bản.
- **Tiến độ video:** nhập thời lượng theo giây khi tải video. Các video cũ thiếu thời lượng cần cập nhật trước khi hệ thống tính được trạng thái hoàn thành.
- **Thanh toán:** hệ thống hướng dẫn chuyển khoản thủ công và ghi nhận đối soát, xác nhận, hoàn tiền. Việc chuyển hoặc hoàn tiền tại ngân hàng diễn ra bên ngoài ClassHub.
