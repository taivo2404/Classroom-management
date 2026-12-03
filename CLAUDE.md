@AGENTS.md

# ClassHub: quy tắc cho AI (Claude Code)

Website quản lý lớp học cho giáo viên: lớp, học sinh, khóa học video/tài liệu, bán gói, điểm danh.
Giao diện tiếng Việt. Đây là file quy tắc cố định: đọc kỹ trước khi viết code.

## Tài liệu nguồn (đọc đúng mục trước khi làm)

- `PRD.md`: yêu cầu, màn hình, chính sách truy cập, ngoại lệ. **Khi mâu thuẫn, PRD mục 4 (quyết định D-xx) thắng.**
- `supabase/README.md`: SQL, RLS, danh sách RPC, quy tắc ghi dữ liệu.
- `erd-v2.mmd`: sơ đồ ERD.
- Khi nhận việc, trích mã tham chiếu: `AC-xx`, `EX-xx`, `BR-xx`, `AP-xx`, `SEC-xx`, màn hình `CL/CO/ST/AU/DB/AD-xx`.

## Lệnh

```bash
npm run dev          # chạy cục bộ (cần .env.local, xem .env.example)
npm run check        # lint + typecheck + test (PHẢI xanh trước mỗi commit)
npm test             # Vitest
supabase start       # Postgres + Auth + Mailpit (đọc email xác nhận ở :54324)
supabase db reset    # áp lại migration từ đầu
supabase test db     # pgTAP: RLS, quyền, ngoại lệ
npx supabase gen types typescript > src/lib/supabase/database.types.ts   # CLI v3: mặc định là DB local (v2 cần thêm --local)
```

## Stack (đã chốt, không thêm thư viện khi chưa hỏi)

Next.js 16 (App Router, **Cache Components bật**, `proxy.ts` thay `middleware.ts`), React 19, TypeScript strict,
Tailwind 4, Supabase (`@supabase/ssr`), Zod 4, Vitest. Component UI tự viết theo kiểu shadcn trong `src/components/ui`.

**Next.js bản này khác dữ liệu huấn luyện của bạn.** Trước khi viết code về routing, caching, cookies, proxy,
Server Actions: đọc mục tương ứng trong `node_modules/next/dist/docs/` (xem `AGENTS.md`).
Hai điểm đã gặp ở lát 1:
- Đọc `cookies()`/`searchParams` (dữ liệu theo request) phải nằm trong `<Suspense>`, nếu không `next build` lỗi.
  Mẫu: trang đồng bộ bọc một component async trong `<Suspense>` (xem `src/app/teacher/page.tsx`).
- Không dùng `next/font/google` (build offline và CI không tải được phông). Dùng phông hệ thống như hiện tại.

## Kiến trúc và ranh giới

```
src/app/            trang, route handler; mỏng, chỉ ghép UI và gọi src/server
src/actions/        Server Actions ('use server'): validate Zod → gọi src/server → redirect
src/server/         truy cập dữ liệu và nghiệp vụ phía server (DAL). MỌI truy vấn DB nằm ở đây
src/lib/            hàm thuần (slug, routing, validation Zod), client Supabase
src/components/     UI; client component chỉ khi cần tương tác
supabase/           migration, test pgTAP (nguồn sự thật của schema và quyền)
```

## Quy tắc bắt buộc

**Xác thực và phân quyền**
1. Người dùng hiện tại chỉ lấy qua `getSessionContext()/requireTeacher()/requireStudent()` trong `src/server/session.ts`.
   Dùng `auth.getUser()`, **không dùng `getSession()`** để quyết định quyền (cookie có thể bị giả).
2. Mọi trang và mọi Server Action tự xác thực lại. `proxy.ts` chỉ làm mới phiên và chuyển hướng lạc quan, không phải kiểm soát truy cập.
3. Vai trò (`users.account_type`) gán một lần lúc đăng ký và không đổi được (D-06). Tài khoản giáo viên không mua khóa,
   không nhập mã lớp, không có hồ sơ học sinh (D-07). Đừng viết code lách qua các ràng buộc này; quyền thật nằm ở DB.
4. **RLS là hàng rào thật.** Không dựa vào việc ẩn nút. Không dùng khóa `service_role` trong code người dùng gọi tới;
   nếu cần, tạo module riêng `src/server/admin/*` và **hỏi trước**. Không đặt bí mật vào biến `NEXT_PUBLIC_*`.

**Ghi dữ liệu (xem bảng RPC trong `supabase/README.md`)**
5. Các bảng `orders, payments, refunds, course_access_grants, lesson_progress, video_watch_segments, audit_logs,
   invite_codes, join_requests` **chỉ đọc qua REST**; ghi bằng RPC. Mọi cấp/thu hồi quyền chỉ qua hàm trong DB (BR-01).
6. Lỗi nghiệp vụ từ RPC là `P0001` với `message` là mã lỗi (`CLASS_FULL`, `ALREADY_ENROLLED`...). Ánh xạ sang tiếng Việt
   ở `src/server/*`, đừng hiển thị nguyên văn lỗi DB cho người dùng.
7. Tiền là số nguyên đồng (VND), không số thực. Thời gian lưu `timestamptz`, hiển thị theo `Asia/Ho_Chi_Minh`.
8. Validate mọi input ở server bằng Zod (`src/lib/validation`). Kiểm tra phía client chỉ để tiện cho người dùng.
9. Đổi schema = thêm file migration mới trong `supabase/migrations`, kèm test pgTAP. Không sửa migration đã có,
   không sửa tay trên dashboard. Sau đó sinh lại `database.types.ts`.

**Code**
10. Mỗi component một file, tên file kebab-case, tên component PascalCase, tối đa khoảng 150 dòng.
11. Không thêm thư viện khi chưa hỏi. Không sửa file ngoài phạm vi yêu cầu. Không bình luận bằng tiếng Anh trong code mới
    (bình luận và chuỗi giao diện bằng tiếng Việt, tên biến và hàm bằng tiếng Anh).
12. Hàm nghiệp vụ nhận `client` làm tham số (xem `createWorkspace`) để test được bằng client giả.
13. Không hardcode bí mật. `.env*` đã nằm trong `.gitignore` (trừ `.env.example`).

## Quy trình mỗi tính năng (plan → code → test → review → commit)

1. Nhánh mới `feat/<tên>`. **Plan trước, chưa viết code:** đọc mục PRD liên quan, liệt kê file sẽ tạo/sửa, rủi ro, thứ tự.
2. Làm từng phần nhỏ. Viết test cùng lúc: Vitest cho logic thuần; pgTAP khi đụng DB; ca ngoại lệ `EX-xx` thành test.
3. Chạy `npm run check`, rồi chạy tay trên trình duyệt (kể cả điện thoại hẹp).
4. Review `git diff`, giải thích những gì đã đổi. Commit nhỏ, message rõ.
5. Sau 3 lần sửa lỗi không xong: dừng, `git reset`, mô tả lại vấn đề, giải thích nguyên nhân gốc trước khi sửa.

## Trạng thái

Lát 1 xong: đăng ký/đăng nhập (AU-01), chọn vai trò, tạo workspace, khung trang giáo viên/học sinh.
Lát 2 có luồng lớp, hồ sơ học sinh và thành viên. Mục công việc ở tổng quan lớp còn thiếu.
Lát 3 có trình biên tập khóa học, học liệu Storage và xem trước cho chủ workspace (CO-01 đến CO-05).
Đã triển khai các luồng ứng dụng lát 4–8. Cấu hình JWT ký học liệu học sinh và quy trình vận hành xem ở `README.md`.
Lộ trình và các câu hỏi mở trước khi ra mắt ở `PRD.md` mục 15–16.
Chưa có: Playwright E2E, quên mật khẩu, đăng nhập Google (chỉ học sinh, xem PRD AU-01).
