#!/usr/bin/env bash
# Chạy toàn bộ migration + test trên PostgreSQL THƯỜNG (không cần Supabase), dùng mock ở tests/support.
# Yêu cầu: PostgreSQL 15+, pgTAP (gói postgresql-XX-pgtap) và pg_prove. Dùng biến PG* của libpq để kết nối.
#   bash tools/db-tests/run_local.sh
# Với Supabase CLI thật: `supabase test db` (đã có sẵn auth, roles, pgTAP).
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
DB="${DB:-classhub_test}"

dropdb --if-exists "$DB" >/dev/null 2>&1 || true
createdb "$DB"
psql -X -q -v ON_ERROR_STOP=1 -1 -d "$DB" -f "$root/tools/db-tests/support/00_supabase_mock.sql"
for f in "$root"/supabase/migrations/*.sql; do
  echo "migration: $(basename "$f")"
  psql -X -q -v ON_ERROR_STOP=1 -1 -d "$DB" -f "$f"
done
bash "$root/tools/db-tests/build.sh"
pg_prove -d "$DB" "$root"/supabase/tests/database/*.test.sql
DB="${DB}_conc" bash "$root/tools/db-tests/concurrency/run_concurrency.sh"
