# Smoke test đường ống (không cần Supabase)

Kịch bản này chạy bản build thật của Next.js với một máy chủ Supabase **giả** trong bộ nhớ (`mock-supabase.mjs`),
gửi biểu mẫu như trình duyệt không bật JavaScript. Nó kiểm cookie phiên, chuyển hướng theo vai trò, Server Action
và thông báo lỗi. Nó **không** kiểm RLS hay hành vi thật của GoTrue/PostgREST: việc đó là của `supabase test db`
và của Playwright khi có Supabase thật.

```bash
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_dummy_key_for_smoke_test
export NEXT_PUBLIC_SITE_URL=http://localhost:3111
npm run build
node e2e-smoke/mock-supabase.mjs &          # cổng 54399
npx next start -p 3111 &
python3 e2e-smoke/run.py                    # cần: pip install requests
```

Đặt `CLASSHUB_SMOKE_PORT` và `CLASSHUB_SMOKE_BASE_URL` nếu cần dùng cổng khác. Chọn cùng địa chỉ trong các biến Supabase và site khi chạy Next.js.
