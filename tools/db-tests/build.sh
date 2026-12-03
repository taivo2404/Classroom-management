#!/usr/bin/env bash
# Ghép helpers + thân test thành MỘT file test duy nhất đặt vào supabase/tests/database/.
# Mã nguồn test nằm ngoài supabase/tests vì `supabase test db` chạy đệ quy mọi file .sql trong thư mục đó.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$here/../../supabase/tests/database/classhub.test.sql"
mkdir -p "$(dirname "$out")"
{
  echo "-- FILE SINH TỰ ĐỘNG bởi tools/db-tests/build.sh từ tools/db-tests/src/*.sql. Đừng sửa tay."
  echo "begin;"
  echo "create extension if not exists pgtap with schema extensions;"
  echo "set local search_path = extensions, public, tests;"
  cat "$here/src/helpers.sql"
  echo "select * from no_plan();"
  cat "$here/src/classhub.body.sql"
  echo "select * from finish();"
  echo "rollback;"
} > "$out"
echo "đã tạo $out ($(wc -l < "$out") dòng)"
