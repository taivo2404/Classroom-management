#!/usr/bin/env bash
# Kiểm tra đồng thời thật bằng hai phiên psql song song (pgTAP chạy một transaction nên không làm được).
#   EX-05  : hai yêu cầu xác nhận cùng một đơn  -> đúng 1 grant, 1 thành viên, 1 nhật ký, cả hai thành công
#   BR-03.4: hai đơn khác nhau tranh 1 chỗ cuối -> đúng 1 thành công, 1 CLASS_FULL, sĩ số không vượt
# Cần: DB trống có quyền tạo; biến PSQL (mặc định "psql -X -q -t -A"), DB (mặc định classhub_conc).
set -uo pipefail
root="$(cd "$(dirname "$0")/../../.." && pwd)"
DB="${DB:-classhub_conc}"
PSQL="${PSQL:-psql -X -q -t -A}"
run() { $PSQL -v ON_ERROR_STOP=1 -d "$DB" "$@"; }

dropdb --if-exists "$DB" >/dev/null 2>&1; createdb "$DB"
# Glob phải gắn $root ngay trong danh sách để chạy đúng dù đứng ở thư mục nào
for f in "$root/tools/db-tests/support/00_supabase_mock.sql" "$root"/supabase/migrations/*.sql "$root/tools/db-tests/src/helpers.sql"; do
  run -1 -f "$f" >/dev/null
done
run -c "select tests.seed(); do \$\$ begin perform tests.mkuser(n) from generate_series(1, 6) n; end \$\$;" >/dev/null
GV1="$(run -c "select tests.u('gv1')")"; L1="$(run -c "select tests.u('L1')")"; O2="$(run -c "select tests.u('O2')")"

confirm_session() {  # $1=order  $2=giây chờ trước khi bắt đầu  $3=giây giữ transaction  $4=file kết quả
  $PSQL -v ON_ERROR_STOP=0 -d "$DB" > "$4" 2>&1 <<SQL
select pg_sleep($2);
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$GV1', true);
select public.confirm_order('$1');
select pg_sleep($3);
commit;
SQL
}
ok=0; bad() { echo "THẤT BẠI: $*"; ok=1; }

# ---- EX-05 ----
O_A="$(run -c "select tests.mk_order(tests.uid(1), '$O2')")"
confirm_session "$O_A" 0   2 /tmp/conc_a.txt &
confirm_session "$O_A" 0.7 0 /tmp/conc_b.txt &
wait
n_ok=$(cat /tmp/conc_a.txt /tmp/conc_b.txt | grep -c '"ok": true')
n_dup=$(cat /tmp/conc_a.txt /tmp/conc_b.txt | grep -c '"already_confirmed": true')
[ "$n_ok" = 2 ]  || bad "EX-05: cả hai yêu cầu phải thành công (được $n_ok)"
[ "$n_dup" = 1 ] || bad "EX-05: đúng một yêu cầu phải trả already_confirmed (được $n_dup)"
[ "$(run -c "select count(*) from course_access_grants where order_id='$O_A'")" = 1 ] || bad "EX-05: phải đúng 1 grant"
[ "$(run -c "select count(*) from class_members where student_id=tests.sid(tests.uid(1)) and class_id='$L1'")" = 1 ] || bad "EX-05: phải đúng 1 thành viên"
[ "$(run -c "select count(*) from audit_logs where action='order.confirm' and entity_id='$O_A'")" = 1 ] || bad "EX-05: phải đúng 1 nhật ký"
echo "EX-05 (xác nhận hai lần đồng thời): $([ $ok = 0 ] && echo ĐẠT || echo KHÔNG ĐẠT)"

# ---- Đua chỗ cuối ----
O_B="$(run -c "select tests.mk_order(tests.uid(2), '$O2')")"
O_C="$(run -c "select tests.mk_order(tests.uid(3), '$O2')")"
run -c "update classes set capacity = (select count(*) + 1 from class_members where class_id='$L1' and status='active') where id='$L1'" >/dev/null
confirm_session "$O_B" 0   2 /tmp/conc_c.txt &
confirm_session "$O_C" 0.7 0 /tmp/conc_d.txt &
wait
n_ok=$(cat /tmp/conc_c.txt /tmp/conc_d.txt | grep -c '"ok": true')
n_full=$(cat /tmp/conc_c.txt /tmp/conc_d.txt | grep -c 'CLASS_FULL')
cap=$(run -c "select capacity from classes where id='$L1'")
act=$(run -c "select count(*) from class_members where class_id='$L1' and status='active'")
[ "$n_ok" = 1 ]   || bad "BR-03.4: đúng 1 đơn phải thành công (được $n_ok)"
[ "$n_full" -ge 1 ] || bad "BR-03.4: đơn còn lại phải nhận CLASS_FULL"
[ "$act" = "$cap" ] || bad "BR-03.4: sĩ số $act không khớp capacity $cap"
echo "BR-03.4 (hai đơn tranh chỗ cuối, sĩ số $act/$cap): $([ $ok = 0 ] && echo ĐẠT || echo KHÔNG ĐẠT)"
exit $ok
