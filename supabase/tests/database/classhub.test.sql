-- FILE SINH TỰ ĐỘNG bởi tools/db-tests/build.sh từ tools/db-tests/src/*.sql. Đừng sửa tay.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, tests;
-- =============================================================================
-- Hàm hỗ trợ kiểm thử. build.sh ghép file này vào đầu tests/database/classhub.test.sql.
-- Tạo trong transaction của bài test nên được rollback, không để lại gì trong DB.
-- =============================================================================
create schema if not exists tests;
grant usage on schema tests to public;
alter default privileges in schema tests grant execute on functions to public;

-- ID cố định theo tên để đọc test cho dễ
create or replace function tests.u(p_name text) returns uuid language sql immutable as $$
  select ('a0000000-0000-4000-8000-' || lpad(array_position(array[
    'gv1','gv2','hsa','hsb','adm',
    'W1','W2','L1','L2','LX',
    'C1','C2','CX','CXd','S1','SX','SXd',
    'Ls1','Ls2','Ls3','LsX','LsXd','A1','A2','AX',
    'O1','O2','O3','OX','OXd','sa','sb','sx','SS1'
  ], p_name)::text, 12, '0'))::uuid
$$;
create or replace function tests.uid(p_n int) returns uuid language sql immutable as $$
  select ('b0000000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid
$$;

-- Đổi vai trò như một request của PostgREST
create or replace function tests.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid::text, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  set local role authenticated;
end $$;
create or replace function tests.act_as_anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
end $$;
create or replace function tests.as_postgres() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

-- Truy vấn bỏ qua RLS để kiểm tra trạng thái thật (chỉ dùng trong test)
create or replace function tests.n(p_sql text) returns bigint language plpgsql security definer as $$
declare v bigint; begin execute p_sql into v; return v; end $$;
create or replace function tests.t(p_sql text) returns text language plpgsql security definer as $$
declare v text; begin execute p_sql into v; return v; end $$;

-- Đếm số dòng NGƯỜI GỌI nhìn thấy (chạy với quyền người gọi nên chịu RLS)
create or replace function tests.visible_rows(p_table text, p_where text) returns bigint language plpgsql as $$
declare v bigint;
begin
  execute format('select count(*) from public.%I where %s', p_table, p_where) into v;
  return v;
end $$;

-- Số dòng một lệnh ghi thực sự tác động (chạy với quyền người gọi nên chịu RLS)
create or replace function tests.affected(p_sql text) returns bigint language plpgsql as $$
declare v bigint;
begin
  execute p_sql;
  get diagnostics v = row_count;
  return v;
end $$;

-- Bộ nhớ nhỏ để chuyền id giữa các bước
create table tests.ctx (k text primary key, v text);
grant all on tests.ctx to public;
create or replace function tests.put(p_k text, p_v text) returns void language sql security definer as $$
  insert into tests.ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create or replace function tests.get(p_k text) returns text language sql security definer stable as $$
  select v from tests.ctx where k = p_k
$$;
create or replace function tests.o(p_k text) returns uuid language sql security definer stable as $$
  select v::uuid from tests.ctx where k = p_k
$$;

create or replace function tests.mkuser(p_n int, p_verified boolean default true, p_type text default null) returns uuid
language plpgsql security definer as $$
begin
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
  values (tests.uid(p_n), 'u' || p_n || '@t.test', case when p_verified then now() end,
          case when p_type is null then '{}'::jsonb else jsonb_build_object('account_type', p_type) end);
  return tests.uid(p_n);
end $$;

-- Hồ sơ học sinh của một tài khoản trong W1
create or replace function tests.sid(p_user uuid) returns uuid language sql security definer stable as $$
  select id from public.students where user_id = p_user and workspace_id = tests.u('W1')
$$;

-- Dữ liệu mẫu theo PRD mục 14.1 (+ vài bản ghi riêng tư của W2 để kiểm cô lập)
create or replace function tests.seed() returns void language plpgsql security definer as $$
begin
  -- Vai trò giáo viên được chọn lúc đăng ký (metadata), đúng như luồng thật (D-06)
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (tests.u('gv1'), 'gv1@t.test', now(), '{"account_type": "teacher"}'),
    (tests.u('gv2'), 'gv2@t.test', now(), '{"account_type": "teacher"}'),
    (tests.u('hsa'), 'hsa@t.test', now(), '{"account_type": "student"}'),
    (tests.u('hsb'), 'hsb@t.test', now(), '{}'),
    (tests.u('adm'), 'adm@t.test', now(), '{}');
  update public.users set platform_role = 'admin' where id = tests.u('adm');

  insert into public.workspaces (id, owner_user_id, name, slug) values
    (tests.u('W1'), tests.u('gv1'), 'Toán cô Lan', 'toan-co-lan'),
    (tests.u('W2'), tests.u('gv2'), 'Lý thầy Bình', 'ly-thay-binh');

  insert into public.classes (id, workspace_id, name, capacity, join_mode) values
    (tests.u('L1'), tests.u('W1'), 'Toán 10A', 37, 'auto'),
    (tests.u('L2'), tests.u('W1'), 'Toán 11B', null, 'approval'),
    (tests.u('LX'), tests.u('W2'), 'Lý 12C', null, 'auto');

  insert into public.courses (id, workspace_id, title, status) values
    (tests.u('C1'),  tests.u('W1'), 'Toán 10', 'published'),
    (tests.u('CX'),  tests.u('W2'), 'Lý 12 (công khai)', 'published'),
    (tests.u('CXd'), tests.u('W2'), 'Lý 12 (nháp)', 'draft');
  insert into public.course_sections (id, workspace_id, course_id, title) values
    (tests.u('S1'),  tests.u('W1'), tests.u('C1'),  'Chương 1'),
    (tests.u('SX'),  tests.u('W2'), tests.u('CX'),  'Chương 1'),
    (tests.u('SXd'), tests.u('W2'), tests.u('CXd'), 'Chương nháp');
  insert into public.lessons (id, workspace_id, course_id, section_id, title) values
    (tests.u('Ls1'),  tests.u('W1'), tests.u('C1'),  tests.u('S1'),  'Bài 1'),
    (tests.u('Ls2'),  tests.u('W1'), tests.u('C1'),  tests.u('S1'),  'Bài 2'),
    (tests.u('LsX'),  tests.u('W2'), tests.u('CX'),  tests.u('SX'),  'Bài X'),
    (tests.u('LsXd'), tests.u('W2'), tests.u('CXd'), tests.u('SXd'), 'Bài nháp');
  insert into public.lesson_assets (id, workspace_id, lesson_id, kind, status, duration_sec, storage_key) values
    (tests.u('A1'), tests.u('W1'), tests.u('Ls1'), 'video', 'ready', 1254, 'w1/ls1.mp4'),
    (tests.u('A2'), tests.u('W1'), tests.u('Ls2'), 'pdf',   'ready', null, 'w1/ls2.pdf'),
    (tests.u('AX'), tests.u('W2'), tests.u('LsX'), 'video', 'ready', 600,  'w2/lsx.mp4');
  update public.lessons set status = 'published' where id in (tests.u('Ls1'), tests.u('Ls2'), tests.u('LsX'));

  insert into public.course_offerings (id, workspace_id, course_id, class_id, kind, title, price_vnd, status) values
    (tests.u('O1'),  tests.u('W1'), tests.u('C1'),  null,           'self_paced',  'Toán 10 tự học',      349000, 'on_sale'),
    (tests.u('O2'),  tests.u('W1'), tests.u('C1'),  tests.u('L1'),  'class_bound', 'Toán 10 theo lớp 10A', 497000, 'on_sale'),
    (tests.u('OX'),  tests.u('W2'), tests.u('CX'),  null,           'self_paced',  'Lý 12 tự học',        289000, 'on_sale'),
    (tests.u('OXd'), tests.u('W2'), tests.u('CXd'), null,           'self_paced',  'Lý 12 nháp',          289000, 'draft');

  insert into public.students (id, workspace_id, user_id, full_name, email) values
    (tests.u('sa'), tests.u('W1'), tests.u('hsa'), 'Học sinh A', 'hsa@t.test'),
    (tests.u('sb'), tests.u('W1'), tests.u('hsb'), 'Học sinh B', 'hsb@t.test'),
    (tests.u('sx'), tests.u('W2'), null,           'Học sinh X', 'x@t.test');
  insert into public.class_members (workspace_id, class_id, student_id, source) values
    (tests.u('W1'), tests.u('L1'), tests.u('sa'), 'teacher'),
    (tests.u('W1'), tests.u('L1'), tests.u('sb'), 'teacher');
end $$;

-- Học sinh đặt đơn (và báo chuyển khoản). Trả về id đơn; kết thúc ở vai postgres.
create or replace function tests.mk_order(p_user uuid, p_offering uuid, p_amount bigint default null, p_pay boolean default true)
returns uuid language plpgsql as $$
declare v_order uuid; v_price bigint;
begin
  perform tests.act_as(p_user);
  v_order := public.create_order(p_offering);
  if p_pay then
    select price_vnd into v_price from public.orders where id = v_order;
    perform public.record_payment(v_order, coalesce(p_amount, v_price), 'REF-' || replace(v_order::text, '-', ''));
  end if;
  perform tests.as_postgres();
  return v_order;
end $$;

-- Giáo viên GV-1 xác nhận đơn
create or replace function tests.confirm(p_order uuid, p_note text default null) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.act_as(tests.u('gv1'));
  r := public.confirm_order(p_order, p_note);
  perform tests.as_postgres();
  return r;
end $$;
select * from no_plan();
-- =============================================================================
-- Bộ test ClassHub (PRD mục 13, 14). Một transaction, dữ liệu mẫu theo PRD 14.1.
-- Mỗi kịch bản dùng tài khoản riêng (tests.uid(n)) nên không ảnh hưởng nhau.
-- =============================================================================
select tests.seed();
do $$ begin perform tests.mkuser(n, n <> 22) from generate_series(1, 60) n; end $$;

-- -----------------------------------------------------------------------------
-- 0. Nền tảng
-- -----------------------------------------------------------------------------
select is((select count(*) from pg_tables where schemaname = 'public'), 24::bigint,
          'schema: 22 bảng ERD v2, invite_attempts và workspace_payment_settings');
select is((select count(*) from pg_tables where schemaname = 'public' and not rowsecurity), 0::bigint,
          'RLS bật trên mọi bảng public');
select is((select count(*) from information_schema.role_table_grants
            where grantee = 'anon' and table_schema = 'public'), 0::bigint,
          'anon không có quyền trên bảng nào');
select is((select count(*) from information_schema.routine_privileges
            where grantee in ('PUBLIC', 'anon') and routine_schema in ('public', 'app')), 0::bigint,
          'không hàm nào mở cho PUBLIC/anon');

-- Dữ liệu cho cả hai workspace để các phép đếm "không thấy" không bị rỗng giả
do $$
declare
  w1 uuid := tests.u('W1'); w2 uuid := tests.u('W2');
  v_pay uuid; v_ord uuid;
begin
  -- W2
  insert into public.class_members (workspace_id, class_id, student_id, source)
    values (w2, tests.u('LX'), tests.u('sx'), 'teacher');
  insert into public.class_courses (workspace_id, class_id, course_id) values (w2, tests.u('LX'), tests.u('CX'));
  insert into public.invite_codes (workspace_id, class_id, code) values (w2, tests.u('LX'), 'W2W2W2W2');
  insert into public.join_requests (workspace_id, class_id, user_id) values (w2, tests.u('LX'), tests.u('hsb'));
  insert into public.class_sessions (workspace_id, class_id, title, starts_at, ends_at)
    values (w2, tests.u('LX'), 'Buổi 1 (W2)', now(), now() + interval '90 minutes');
  insert into public.attendance (workspace_id, session_id, student_id, status)
    select w2, id, tests.u('sx'), 'present' from public.class_sessions where workspace_id = w2;
  insert into public.orders (workspace_id, offering_id, student_id, buyer_user_id, price_vnd, transfer_code, status)
    values (w2, tests.u('OX'), tests.u('sx'), tests.u('hsb'), 289000, 'CHW2ORDER1', 'confirmed') returning id into v_ord;
  insert into public.payments (workspace_id, order_id, amount_vnd, status, verified_at)
    values (w2, v_ord, 289000, 'matched', now()) returning id into v_pay;
  insert into public.refunds (workspace_id, order_id, payment_id, amount_vnd) values (w2, v_ord, v_pay, 10000);
  insert into public.lesson_progress (workspace_id, student_id, lesson_id, status)
    values (w2, tests.u('sx'), tests.u('LsX'), 'in_progress');
  insert into public.video_watch_segments (workspace_id, student_id, lesson_id, asset_id, start_sec, end_sec)
    values (w2, tests.u('sx'), tests.u('LsX'), tests.u('AX'), 0, 30);
  perform app.write_audit(w2, 'teacher', 'test.seed', 'workspaces', w2);

  -- W1 (chưa gắn khóa vào L1 để hsb chưa có quyền ở SEC-05)
  insert into public.class_courses (workspace_id, class_id, course_id) values (w1, tests.u('L2'), tests.u('C1'));
  insert into public.invite_codes (workspace_id, class_id, code) values (w1, tests.u('L1'), 'W1W1W1W1');
  insert into public.join_requests (workspace_id, class_id, user_id) values (w1, tests.u('L2'), tests.u('hsb'));
  insert into public.class_sessions (id, workspace_id, class_id, title, starts_at, ends_at)
    values (tests.u('SS1'), w1, tests.u('L1'), 'Buổi 1', now(), now() + interval '90 minutes');
  insert into public.attendance (workspace_id, session_id, student_id, status) values
    (w1, tests.u('SS1'), tests.u('sa'), 'present'), (w1, tests.u('SS1'), tests.u('sb'), 'absent');
  insert into public.orders (workspace_id, offering_id, student_id, buyer_user_id, price_vnd, transfer_code, status)
    values (w1, tests.u('O1'), tests.u('sb'), tests.u('hsb'), 349000, 'CHW1ORDER1', 'confirmed') returning id into v_ord;
  insert into public.payments (workspace_id, order_id, amount_vnd, status, verified_at)
    values (w1, v_ord, 349000, 'matched', now()) returning id into v_pay;
  insert into public.refunds (workspace_id, order_id, payment_id, amount_vnd) values (w1, v_ord, v_pay, 10000);
  perform app.grant_access(w1, tests.u('sb'), tests.u('C1'), 'manual', null, null, now() - interval '1 day');  -- hết hạn
  insert into public.lesson_progress (workspace_id, student_id, lesson_id, status)
    values (w1, tests.u('sb'), tests.u('Ls1'), 'in_progress');
  insert into public.video_watch_segments (workspace_id, student_id, lesson_id, asset_id, start_sec, end_sec)
    values (w1, tests.u('sb'), tests.u('Ls1'), tests.u('A1'), 0, 40);
  perform app.write_audit(w1, 'teacher', 'test.seed', 'workspaces', w1);
end $$;

-- -----------------------------------------------------------------------------
-- SEC-01: cô lập tenant trên MỌI bảng
-- -----------------------------------------------------------------------------
select tests.act_as(tests.u('gv1'));
select is(tests.visible_rows(t.tbl, format('workspace_id = %L and %s', tests.u('W2'), t.pred)), 0::bigint,
          'SEC-01: gv1 không đọc được ' || t.tbl || ' riêng tư của workspace khác')
  from (values
    ('students', 'true'), ('classes', 'true'), ('class_members', 'true'), ('invite_codes', 'true'),
    ('join_requests', 'true'), ('class_sessions', 'true'), ('attendance', 'true'), ('lesson_assets', 'true'),
    ('class_courses', 'true'), ('orders', 'true'), ('payments', 'true'), ('refunds', 'true'),
    ('course_access_grants', 'true'), ('lesson_progress', 'true'), ('video_watch_segments', 'true'),
    ('audit_logs', 'true'),
    ('courses',          format('id = %L', tests.u('CXd'))),
    ('course_sections',  format('id = %L', tests.u('SXd'))),
    ('lessons',          format('id = %L', tests.u('LsXd'))),
    ('course_offerings', format('id = %L', tests.u('OXd')))
  ) as t(tbl, pred);

select tests.act_as(tests.u('gv2'));
select is(tests.visible_rows(t.tbl, format('workspace_id = %L', tests.u('W1'))), 0::bigint,
          'SEC-01: gv2 không đọc được ' || t.tbl || ' của workspace khác')
  from (values
    ('students'), ('classes'), ('class_members'), ('invite_codes'), ('join_requests'), ('class_sessions'),
    ('attendance'), ('lesson_assets'), ('class_courses'), ('orders'), ('payments'), ('refunds'),
    ('course_access_grants'), ('lesson_progress'), ('video_watch_segments'), ('audit_logs')
  ) as t(tbl);
-- đối chứng: gv2 thấy dữ liệu của chính mình trên cùng các bảng
select ok(tests.visible_rows(t.tbl, format('workspace_id = %L', tests.u('W2'))) > 0,
          'SEC-01 (đối chứng): gv2 thấy ' || t.tbl || ' của mình')
  from (values
    ('students'), ('classes'), ('class_members'), ('invite_codes'), ('join_requests'), ('class_sessions'),
    ('attendance'), ('lesson_assets'), ('class_courses'), ('orders'), ('payments'), ('refunds'),
    ('course_access_grants'), ('lesson_progress'), ('video_watch_segments'), ('audit_logs')
  ) as t(tbl);

-- Danh mục công khai là CHỦ ĐÍCH: khóa đang bán thì ai đăng nhập cũng thấy; nháp thì không
select tests.act_as(tests.u('gv1'));
select is(tests.visible_rows('courses', format('id = %L', tests.u('CX'))), 1::bigint,
          'danh mục: khóa đang bán công khai của workspace khác là thấy được (ST-01)');
select is(tests.visible_rows('lesson_assets', format('lesson_id = %L', tests.u('LsX'))), 0::bigint,
          'danh mục: nhưng học liệu (asset) của khóa đó thì không');

-- -----------------------------------------------------------------------------
-- SEC-02 / SEC-03: học sinh chỉ thấy dữ liệu của chính mình
-- -----------------------------------------------------------------------------
select tests.act_as(tests.u('hsa'));
select is(tests.visible_rows(t, format('student_id = %L', tests.u('sb'))), 0::bigint,
          'SEC-02: hsa không đọc được ' || t || ' của hsb')
  from unnest(array['attendance', 'lesson_progress', 'orders', 'course_access_grants',
                    'video_watch_segments', 'class_members']) as t;
select is(tests.visible_rows('attendance', format('student_id = %L', tests.u('sa'))), 1::bigint,
          'SEC-02 (đối chứng): hsa thấy điểm danh của mình');
select is(tests.visible_rows('payments', 'true'), 0::bigint, 'SEC-02: hsa không thấy khoản chuyển của hsb');
select is(tests.visible_rows('refunds', 'true'),  0::bigint, 'SEC-02: hsa không thấy hoàn tiền của hsb');
select is(tests.visible_rows('class_members', format('class_id = %L', tests.u('L1'))), 1::bigint,
          'SEC-03: hsa chỉ thấy dòng thành viên của mình trong lớp 10A, không thấy học sinh khác');
select is(tests.visible_rows('students', format('workspace_id = %L', tests.u('W1'))), 1::bigint,
          'SEC-03: hsa chỉ thấy hồ sơ của mình');
select is(tests.visible_rows('classes', format('id = %L', tests.u('L1'))), 1::bigint,
          'SEC-03: hsa thấy thông tin lớp của mình');
select is(tests.visible_rows('classes', format('id = %L', tests.u('L2'))), 0::bigint,
          'SEC-03: hsa không thấy lớp mình không tham gia');
select tests.act_as(tests.u('gv1'));
select is(tests.visible_rows('students', format('workspace_id = %L', tests.u('W1'))), 2::bigint,
          'SEC-03 (đối chứng): gv1 thấy cả hai học sinh');

-- -----------------------------------------------------------------------------
-- SEC-04: ghi vào tiền / quyền / hồ sơ chỉ qua hàm nghiệp vụ
-- -----------------------------------------------------------------------------
select tests.act_as(tests.u('hsa'));
select throws_ok(format($q$insert into public.course_access_grants (workspace_id, student_id, course_id, source)
                            values (%L, %L, %L, 'manual')$q$, tests.u('W1'), tests.u('sa'), tests.u('C1')),
                 '42501', null, 'SEC-04: học sinh không tự cấp quyền học');
select throws_ok(format($q$update public.orders set status = 'confirmed' where id = %L$q$,
                        (select id from public.orders limit 1)),
                 '42501', null, 'SEC-04: học sinh không tự xác nhận đơn');
select throws_ok(format($q$insert into public.orders (workspace_id, offering_id, student_id, buyer_user_id, price_vnd, transfer_code)
                            values (%L, %L, %L, %L, 0, 'CHHACK')$q$,
                        tests.u('W1'), tests.u('O1'), tests.u('sa'), tests.u('hsa')),
                 '42501', null, 'SEC-04: học sinh không tự tạo đơn giá 0 đ');
select throws_ok(format($q$update public.users set platform_role = 'admin' where id = %L$q$, tests.u('hsa')),
                 '42501', null, 'SEC-04: không tự nâng mình thành quản trị viên');
select is(tests.affected(format($q$update public.students set full_name = 'hack' where id = %L$q$, tests.u('sb'))),
          0::bigint, 'SEC-04: học sinh không sửa được hồ sơ người khác (RLS)');
select throws_ok(format('select public.confirm_order(%L)', (select id from public.orders limit 1)),
                 'P0001', 'FORBIDDEN', 'SEC-04: học sinh không gọi được confirm_order');
select tests.act_as(tests.u('gv1'));
select throws_ok(format($q$update public.students set user_id = %L where id = %L$q$, tests.u('hsb'), tests.u('sx')),
                 '42501', null, 'SEC-04: giáo viên không tự gán user_id cho hồ sơ (chỉ qua mã mời/duyệt)');
select throws_ok(format($q$insert into public.course_access_grants (workspace_id, student_id, course_id, source)
                            values (%L, %L, %L, 'manual')$q$, tests.u('W1'), tests.u('sa'), tests.u('C1')),
                 '42501', null, 'SEC-04: giáo viên cũng không ghi trực tiếp grant (phải qua grant_course_access_manual)');
select throws_ok(format($q$update public.payments set status = 'matched' where workspace_id = %L$q$, tests.u('W1')),
                 '42501', null, 'SEC-04: giáo viên không sửa khoản thanh toán trực tiếp');
select throws_ok(format($q$insert into public.invite_codes (workspace_id, class_id, code) values (%L, %L, 'AAAAAAAA')$q$,
                        tests.u('W1'), tests.u('L1')),
                 '42501', null, 'SEC-04: giáo viên không tự đặt mã mời yếu (phải qua create_invite_code)');

-- -----------------------------------------------------------------------------
-- SEC-05 / AC-09 / AP-01 / AP-10: không có quyền thì không xem được video
-- -----------------------------------------------------------------------------
select tests.act_as_anon();
select throws_ok(format('select public.can_view_lesson(%L)', tests.u('Ls1')),
                 '42501', null, 'SEC-05: người chưa đăng nhập không gọi được can_view_lesson');
select tests.act_as(tests.u('hsb'));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'SEC-05/AC-09: hsb chưa có quyền (grant đã hết hạn) thì không xem được');
select is((select count(*) from public.get_lesson_assets(tests.u('Ls1'))), 0::bigint, 'SEC-05: không nhận được metadata video');
select is(tests.visible_rows('lesson_assets', format('lesson_id = %L', tests.u('Ls1'))), 0::bigint,
          'SEC-05: không đọc được storage_key trực tiếp');

select tests.as_postgres();
select app.grant_access(tests.u('W1'), tests.u('sa'), tests.u('C1'), 'manual', null, null, null);
select tests.act_as(tests.u('hsa'));
select ok(public.can_view_lesson(tests.u('Ls1')), 'AP-01: có grant active thì xem được');
select is((select count(*) from public.get_lesson_assets(tests.u('Ls1'))), 1::bigint, 'AP-10: nhận metadata video đã ready');
select tests.as_postgres();
update public.course_access_grants set expires_at = now() - interval '1 minute'
 where student_id = tests.u('sa') and course_id = tests.u('C1');
select tests.act_as(tests.u('hsa'));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'AP-01: grant hết hạn thì không xem được');
select tests.as_postgres();
update public.course_access_grants set expires_at = null
 where student_id = tests.u('sa') and course_id = tests.u('C1');
select app.revoke_grants(tests.u('sa'), 'manual', null, null, tests.u('C1'), 'manual');
select tests.act_as(tests.u('hsa'));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'AP-01: grant đã thu hồi thì không xem được');
select tests.as_postgres();
select app.grant_access(tests.u('W1'), tests.u('sa'), tests.u('C1'), 'manual', null, null, null);
select is((select count(*) from public.course_access_grants
            where student_id = tests.u('sa') and course_id = tests.u('C1') and source = 'manual'), 1::bigint,
          'BR-01: cấp lại đúng một dòng (idempotent), không tạo trùng');
update public.lessons set status = 'hidden' where id = tests.u('Ls1');
select tests.act_as(tests.u('hsa'));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'AP-10: bài bị ẩn thì không cấp quyền xem');
select tests.as_postgres();
update public.lessons set status = 'published' where id = tests.u('Ls1');
select tests.act_as(tests.u('gv1'));
select ok(public.can_view_lesson(tests.u('Ls1')), 'AP-10: giáo viên chủ workspace xem trước không cần grant');
select tests.act_as(tests.u('gv2'));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'AP-10: giáo viên workspace khác không xem được');

-- -----------------------------------------------------------------------------
-- SEC-06: nhật ký chỉ thêm
-- -----------------------------------------------------------------------------
select tests.as_postgres();
select throws_ok($q$update public.audit_logs set reason = 'sửa'$q$, 'P0001', 'AUDIT_LOG_IMMUTABLE',
                 'SEC-06: không UPDATE được nhật ký (kể cả chủ bảng)');
select throws_ok($q$delete from public.audit_logs$q$, 'P0001', 'AUDIT_LOG_IMMUTABLE', 'SEC-06: không DELETE được nhật ký');
select throws_ok($q$truncate public.audit_logs$q$, 'P0001', 'AUDIT_LOG_IMMUTABLE', 'SEC-06: không TRUNCATE được nhật ký');
select tests.act_as(tests.u('gv1'));
select throws_ok($q$update public.audit_logs set reason = 'sửa'$q$, '42501', null, 'SEC-06: giáo viên không sửa được nhật ký');
select throws_ok($q$delete from public.audit_logs$q$, '42501', null, 'SEC-06: giáo viên không xóa được nhật ký');
select throws_ok(format($q$insert into public.audit_logs (workspace_id, actor_role, action, entity_type)
                            values (%L, 'teacher', 'giả mạo', 'x')$q$, tests.u('W1')),
                 '42501', null, 'SEC-06: giáo viên không tự ghi nhật ký giả');

-- -----------------------------------------------------------------------------
-- SEC-07: không trỏ chéo workspace
-- -----------------------------------------------------------------------------
select tests.as_postgres();
insert into public.courses (id, workspace_id, title) values (tests.u('C2'), tests.u('W1'), 'Toán 11 (nháp)');
select throws_ok(format($q$insert into public.class_members (workspace_id, class_id, student_id) values (%L, %L, %L)$q$,
                        tests.u('W1'), tests.u('LX'), tests.u('sa')),
                 '23503', null, 'SEC-07: thành viên của W1 không trỏ được tới lớp của W2');
select throws_ok(format($q$insert into public.orders (workspace_id, offering_id, student_id, buyer_user_id, price_vnd, transfer_code)
                            values (%L, %L, %L, %L, 1, 'CHX1')$q$,
                        tests.u('W1'), tests.u('OX'), tests.u('sa'), tests.u('hsa')),
                 '23503', null, 'SEC-07: đơn của W1 không trỏ được tới gói của W2');
select throws_ok(format($q$insert into public.course_access_grants (workspace_id, student_id, course_id, source)
                            values (%L, %L, %L, 'manual')$q$, tests.u('W1'), tests.u('sa'), tests.u('CX')),
                 '23503', null, 'SEC-07: grant của W1 không trỏ được tới khóa của W2');
select throws_ok(format($q$insert into public.lessons (workspace_id, course_id, section_id, title) values (%L, %L, %L, 'x')$q$,
                        tests.u('W1'), tests.u('C2'), tests.u('S1')),
                 '23503', null, 'SEC-07: bài học phải thuộc đúng khóa của chương (khóa kép 3 cột)');
select throws_ok(format($q$update public.classes set workspace_id = %L where id = %L$q$, tests.u('W2'), tests.u('L1')),
                 'P0001', 'WORKSPACE_ID_IMMUTABLE', 'SEC-07: không chuyển lớp sang workspace khác');
select tests.act_as(tests.u('gv1'));
select throws_ok(format($q$insert into public.classes (workspace_id, name) values (%L, 'lớp lạ')$q$, tests.u('W2')),
                 '42501', null, 'SEC-07: giáo viên không tạo lớp trong workspace người khác (RLS)');
select throws_ok(format($q$update public.classes set workspace_id = %L where id = %L$q$, tests.u('W2'), tests.u('L1')),
                 '42501', null, 'SEC-07: cột workspace_id không có quyền UPDATE');

-- Quản trị viên nền tảng không có đường đọc trực tiếp (BR-08)
select tests.act_as(tests.u('adm'));
select is(tests.visible_rows(t, 'true'), 0::bigint, 'BR-08: quản trị viên không đọc trực tiếp ' || t)
  from unnest(array['students', 'class_members', 'orders', 'payments', 'course_access_grants', 'audit_logs',
                    'lesson_progress', 'attendance']) as t;
select tests.put('support', public.admin_open_support_session(tests.u('W1'), 'Phiếu hỗ trợ #4721: lỗi đơn hàng')::text);
select is(tests.t(format($q$select actor_role from public.audit_logs where id = %L$q$, tests.o('support'))), 'admin',
          'BR-08: phiên hỗ trợ được ghi nhật ký với vai admin');
select throws_ok(format($q$select public.admin_open_support_session(%L, '  ')$q$, tests.u('W1')),
                 'P0001', 'REASON_REQUIRED', 'BR-08: bắt buộc nhập lý do');
select tests.act_as(tests.u('gv1'));
select throws_ok(format($q$select public.admin_open_support_session(%L, 'tôi muốn xem')$q$, tests.u('W1')),
                 'P0001', 'FORBIDDEN', 'BR-08: giáo viên không dùng được cổng quản trị');

-- -----------------------------------------------------------------------------
-- D-06: vai trò gán lúc đăng ký; chỉ giáo viên tạo được workspace
-- -----------------------------------------------------------------------------
select tests.as_postgres();
do $$ begin
  perform tests.mkuser(61, true, 'teacher');
  perform tests.mkuser(62, true, 'admin');        -- cố tình xin quyền admin qua metadata
  perform tests.mkuser(63, true, 'Teacher ');     -- sai chính tả / khác khoảng trắng
end $$;
select is(tests.t(format('select account_type from public.users where id = %L', tests.uid(61))), 'teacher',
          'D-06: đăng ký với account_type = teacher thì là giáo viên');
select is(tests.t(format('select account_type from public.users where id = %L', tests.uid(1))), 'student',
          'D-06: không khai báo thì mặc định là học sinh');
select is(tests.t(format('select account_type || '':'' || platform_role from public.users where id = %L', tests.uid(62))),
          'student:user', 'D-06: metadata "admin" không cấp được vai trò nào cao hơn học sinh');
select is(tests.t(format('select account_type from public.users where id = %L', tests.uid(63))), 'student',
          'D-06: chỉ đúng giá trị "teacher" mới được tính');
select is(tests.t(format('select account_type from public.users where id = %L', tests.u('gv1'))), 'teacher',
          'D-06: dữ liệu mẫu: gv1 là giáo viên');

select tests.act_as(tests.uid(61));
select lives_ok(format($q$insert into public.workspaces (owner_user_id, name, slug) values (%L, 'Văn cô Hoa', 'van-co-hoa')$q$, tests.uid(61)),
                'D-06: giáo viên tạo được workspace');
select throws_ok(format($q$insert into public.workspaces (owner_user_id, name, slug) values (%L, 'Văn cô Hoa 2', 'van-co-hoa-2')$q$, tests.uid(61)),
                 '23505', null, 'D-06: mỗi giáo viên chỉ một workspace');
select throws_ok(format($q$insert into public.workspaces (owner_user_id, name, slug) values (%L, 'Mạo danh', 'mao-danh')$q$, tests.u('gv2')),
                 '42501', null, 'D-06: giáo viên không tạo workspace đứng tên giáo viên khác (RLS: owner_user_id = auth.uid())');
select throws_ok(format($q$update public.users set account_type = 'student' where id = %L$q$, tests.uid(61)),
                 '42501', null, 'D-06: giáo viên không tự đổi vai trò');

select tests.act_as(tests.u('hsa'));
select throws_ok(format($q$insert into public.workspaces (owner_user_id, name, slug) values (%L, 'Lớp lậu', 'lop-lau')$q$, tests.u('hsa')),
                 'P0001', 'OWNER_MUST_BE_TEACHER', 'D-06: học sinh không tạo được workspace (trigger chạy trước RLS nên báo lỗi rõ nghĩa)');
select throws_ok(format($q$update public.users set account_type = 'teacher' where id = %L$q$, tests.u('hsa')),
                 '42501', null, 'D-06: học sinh không tự nâng thành giáo viên');

select tests.as_postgres();
alter table public.workspaces disable trigger workspaces_owner_guard;
select tests.act_as(tests.u('hsa'));
select throws_ok(format($q$insert into public.workspaces (owner_user_id, name, slug) values (%L, 'Lớp lậu 2', 'lop-lau-2')$q$, tests.u('hsa')),
                 '42501', null, 'D-06: riêng tầng RLS (đã tắt trigger) cũng chặn học sinh tạo workspace');
select tests.as_postgres();
alter table public.workspaces enable trigger workspaces_owner_guard;
select throws_ok(format($q$insert into public.workspaces (owner_user_id, name, slug) values (%L, 'Đường vòng', 'duong-vong')$q$, tests.uid(62)),
                 'P0001', 'OWNER_MUST_BE_TEACHER', 'D-06: trigger chặn cả khi đi đường vòng (service_role/postgres)');
select throws_ok(format($q$update public.workspaces set owner_user_id = %L where owner_user_id = %L$q$, tests.uid(1), tests.uid(61)),
                 'P0001', 'OWNER_MUST_BE_TEACHER', 'D-06: không chuyển chủ workspace cho tài khoản học sinh');
update auth.users set raw_user_meta_data = '{"account_type": "teacher"}' where id = tests.uid(1);
select is(tests.t(format('select account_type from public.users where id = %L', tests.uid(1))), 'student',
          'D-06: sửa metadata sau khi đăng ký không đổi được vai trò');

-- -----------------------------------------------------------------------------
-- AP-04: xóa khóa chỉ khi chưa từng có đơn/quyền
-- -----------------------------------------------------------------------------
select tests.act_as(tests.u('gv1'));
select throws_ok(format($q$update public.courses set deleted_at = now() where id = %L$q$, tests.u('C1')),
                 'P0001', 'COURSE_HAS_ENROLLMENTS', 'AP-04: khóa đã có đơn/quyền chỉ được ẩn, không xóa');
select lives_ok(format($q$update public.courses set deleted_at = now() where id = %L$q$, tests.u('C2')),
                'AP-04: khóa chưa từng bán thì xóa mềm được');

-- -----------------------------------------------------------------------------
-- AC-05 / AC-06 / AP-08: một khóa cho hai lớp; hai loại gói cùng mở bán
-- -----------------------------------------------------------------------------
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$insert into public.class_courses (workspace_id, class_id, course_id) values (%L, %L, %L)$q$,
                       tests.u('W1'), tests.u('L1'), tests.u('C1')),
                'AC-05: gắn khóa Toán 10 vào lớp 10A (lớp thứ hai dùng cùng khóa)');
select tests.as_postgres();
select is((select count(*) from public.class_courses where course_id = tests.u('C1') and status = 'active'), 2::bigint,
          'AC-05: một khóa được dùng cho hai lớp');
select is((select count(*) from public.course_access_grants
            where class_id = tests.u('L1') and course_id = tests.u('C1') and source = 'class' and status = 'active'), 2::bigint,
          'AP-08: gắn khóa vào lớp cấp quyền cho mọi thành viên đang active');
select is((select count(*) from public.course_offerings
            where course_id = tests.u('C1') and app.offering_is_open(id)), 2::bigint,
          'AC-06: gói tự học và gói theo lớp mở bán đồng thời');

-- người học thêm vào lớp 11B: có quyền theo lớp; gỡ khóa khỏi lớp thì quyền theo lớp bị thu hồi
insert into public.students (id, workspace_id, user_id, full_name) values (gen_random_uuid(), tests.u('W1'), tests.uid(15), 'HS lớp 11B');
insert into public.class_members (workspace_id, class_id, student_id, source)
  values (tests.u('W1'), tests.u('L2'), tests.sid(tests.uid(15)), 'teacher');
select is((select count(*) from public.course_access_grants
            where student_id = tests.sid(tests.uid(15)) and source = 'class' and status = 'active'), 1::bigint,
          'AP-05: vào lớp thì có quyền theo lớp');
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$update public.class_courses set status = 'removed' where class_id = %L and course_id = %L$q$,
                       tests.u('L2'), tests.u('C1')), 'AP-08: gỡ khóa khỏi lớp');
select is(tests.n(format($q$select count(*) from public.course_access_grants
                             where student_id = %L and status = 'revoked' and revoke_reason = 'course_unassigned'$q$,
                        tests.sid(tests.uid(15)))), 1::bigint, 'AP-08: quyền theo lớp của khóa đó bị thu hồi');

-- -----------------------------------------------------------------------------
-- EX-01 / EX-02 / AC-07 / AP-02: mua lại, mua gói khác cùng khóa, gói tự học không cần vào lớp
-- -----------------------------------------------------------------------------
select tests.put('o1', tests.mk_order(tests.uid(1), tests.u('O1'))::text);
select tests.confirm(tests.o('o1'));
select tests.act_as(tests.uid(1));
select throws_ok(format('select public.create_order(%L)', tests.u('O1')), 'P0001', 'ALREADY_ENROLLED',
                 'EX-01: mua lại gói đang sở hữu bị chặn, báo đã đăng ký');
select is(tests.n(format('select count(*) from public.orders where student_id = %L and offering_id = %L',
                         tests.sid(tests.uid(1)), tests.u('O1'))), 1::bigint, 'EX-01: không tạo đơn trùng');
select ok(public.can_view_lesson(tests.u('Ls1')), 'AC-07: mua gói tự học thì xem được bài học');
select is(tests.n(format('select count(*) from public.class_members where student_id = %L', tests.sid(tests.uid(1)))),
          0::bigint, 'AC-07: không cần tham gia lớp');
select is((select count(*) from public.course_offerings where id = tests.u('O2')), 1::bigint,
          'EX-02: học sinh vẫn thấy gói theo lớp để cân nhắc (kèm quyền hiện có ở ST-02)');
select is((select count(*) from public.course_access_grants where status = 'active'), 1::bigint,
          'EX-02: quyền hiện có hiển thị được cho học sinh');
select lives_ok(format('select public.create_order(%L)', tests.u('O2')),
                'EX-02: cho phép đặt gói theo lớp dù đã có gói tự học');
select tests.put('o1b', tests.mk_order(tests.uid(1), tests.u('O2'))::text);
select tests.confirm(tests.o('o1b'));
select is(tests.n(format($q$select count(*) from public.course_access_grants
                             where student_id = %L and source = 'purchase' and status = 'active'$q$,
                        tests.sid(tests.uid(1)))), 2::bigint,
          'EX-02: có thêm grant của đơn mới, grant của gói tự học giữ nguyên');

-- AP-02: thời hạn của gói được chụp vào grant
select tests.as_postgres();
insert into public.course_offerings (id, workspace_id, course_id, kind, title, price_vnd, access_days, status)
  values (tests.u('O3'), tests.u('W1'), tests.u('C1'), 'self_paced', 'Toán 10 gói 273 ngày', 199000, 273, 'on_sale');
select tests.put('o3', tests.mk_order(tests.uid(40), tests.u('O3'))::text);
select tests.confirm(tests.o('o3'));
select ok(tests.n(format($q$select count(*) from public.course_access_grants
                             where order_id = %L and expires_at between now() + interval '272 days' and now() + interval '274 days'$q$,
                        tests.o('o3'))) = 1, 'AP-02: grant chép expires_at = hiện tại + 273 ngày');
update public.course_offerings set access_days = 11 where id = tests.u('O3');
select ok(tests.n(format($q$select count(*) from public.course_access_grants
                             where order_id = %L and expires_at > now() + interval '200 days'$q$, tests.o('o3'))) = 1,
          'AP-02: đổi thời hạn gói sau đó không ảnh hưởng người đã mua');

-- -----------------------------------------------------------------------------
-- EX-03 / EX-04 / EX-05: chưa xác nhận, sai số tiền, xác nhận hai lần
-- -----------------------------------------------------------------------------
select tests.put('o2', tests.mk_order(tests.uid(2), tests.u('O2'))::text);
select is(tests.t(format('select status from public.orders where id = %L', tests.o('o2'))), 'awaiting_verification',
          'EX-03: đã chuyển khoản, chờ xác minh');
select tests.act_as(tests.uid(2));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'EX-03: chưa được xác nhận thì không xem được video trả phí');
select is(tests.n(format('select count(*) from public.course_access_grants where student_id = %L', tests.sid(tests.uid(2)))),
          0::bigint, 'EX-03: không có grant');
select is(tests.n(format('select count(*) from public.class_members where student_id = %L', tests.sid(tests.uid(2)))),
          0::bigint, 'EX-03: không có tư cách thành viên lớp');
select tests.act_as(tests.u('gv1'));
select throws_ok(format('select public.record_refund(%L, 1000)', tests.o('o2')), 'P0001', 'INVALID_STATE',
                 'EX-03: không hoàn tiền cho đơn chưa xác nhận');

select tests.put('o3x', tests.mk_order(tests.uid(3), tests.u('O2'), 479000)::text);
select is(tests.t(format('select status from public.orders where id = %L', tests.o('o3x'))), 'needs_review',
          'EX-04: chuyển 479.000 ₫ cho đơn 497.000 ₫ thì vào đối soát thủ công');
select is(tests.t(format('select status from public.payments where order_id = %L', tests.o('o3x'))), 'mismatch',
          'EX-04: khoản chuyển được đánh dấu lệch');
select is(tests.n(format('select count(*) from public.course_access_grants where student_id = %L', tests.sid(tests.uid(3)))),
          0::bigint, 'EX-04: không tự cấp quyền');
select tests.act_as(tests.u('gv1'));
select throws_ok(format('select public.confirm_order(%L)', tests.o('o3x')), 'P0001', 'REASON_REQUIRED',
                 'EX-04: xác nhận đơn lệch tiền bắt buộc có lý do');
select lives_ok(format($q$select public.confirm_order(%L, 'Học sinh chuyển thiếu 18.000 ₫, đã trao đổi, đồng ý')$q$, tests.o('o3x')),
                'EX-04: giáo viên chấp nhận kèm lý do');
select tests.put('o4x', tests.mk_order(tests.uid(4), tests.u('O2'), 479000)::text);
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$select public.reject_order(%L, 'Không khớp số tiền, từ chối')$q$, tests.o('o4x')),
                'EX-04: giáo viên từ chối đơn lệch tiền');
select is(tests.n(format('select count(*) from public.course_access_grants where student_id = %L', tests.sid(tests.uid(4)))),
          0::bigint, 'EX-04: đơn bị từ chối không có quyền');

select tests.put('o5', tests.mk_order(tests.uid(5), tests.u('O2'))::text);
select tests.act_as(tests.u('gv1'));
select is((public.confirm_order(tests.o('o5')))->>'already_confirmed', 'false', 'EX-05: lần xác nhận đầu');
select is((public.confirm_order(tests.o('o5')))->>'already_confirmed', 'true', 'EX-05: lần hai trả kết quả cũ, không lỗi');
select is(tests.n(format($q$select count(*) from public.course_access_grants where order_id = %L$q$, tests.o('o5'))),
          1::bigint, 'EX-05/AC-12: đúng 1 grant');
select is(tests.n(format('select count(*) from public.class_members where student_id = %L', tests.sid(tests.uid(5)))),
          1::bigint, 'EX-05/AC-08: đúng 1 thành viên lớp, vào đúng lớp 10A');
select is(tests.n(format($q$select count(*) from public.audit_logs where action = 'order.confirm' and entity_id = %L$q$, tests.o('o5'))),
          1::bigint, 'EX-05: đúng 1 bản ghi nhật ký order.confirm');

-- -----------------------------------------------------------------------------
-- EX-06 / EX-07: lớp đầy, và học sinh đã thuộc lớp mua gói theo lớp
-- -----------------------------------------------------------------------------
select tests.put('o7', tests.mk_order(tests.uid(7), tests.u('O2'))::text);          -- đơn chờ, tạo TRƯỚC khi lớp đầy
select tests.as_postgres();
insert into public.students (workspace_id, user_id, full_name) values (tests.u('W1'), tests.uid(8), 'HS đã ở lớp');
insert into public.class_members (workspace_id, class_id, student_id, source)
  values (tests.u('W1'), tests.u('L1'), tests.sid(tests.uid(8)), 'teacher');
do $$
declare v_active int; i int;
begin
  select count(*) into v_active from public.class_members where class_id = tests.u('L1') and status = 'active';
  for i in 1 .. (37 - v_active) loop
    with s as (insert into public.students (workspace_id, full_name) values (tests.u('W1'), 'HS đệm ' || i) returning id)
    insert into public.class_members (workspace_id, class_id, student_id, source)
      select tests.u('W1'), tests.u('L1'), id, 'teacher' from s;
  end loop;
end $$;
select is((select count(*) from public.class_members where class_id = tests.u('L1') and status = 'active'), 37::bigint,
          'EX-06: lớp 10A đúng 37 thành viên active (sĩ số 37)');
select tests.act_as(tests.uid(6));
select is((select class_full from public.catalog_offering_availability(tests.u('C1')) where offering_id = tests.u('O2')),
          true, 'EX-06a: danh mục báo lớp đầy cho học sinh ngoài lớp');
select is((select class_name from public.catalog_offering_availability(tests.u('C1')) where offering_id = tests.u('O2')),
          'Toán 10A', 'EX-02: danh mục cho biết tên lớp của gói');
select throws_ok(format('select public.create_order(%L)', tests.u('O2')), 'P0001', 'CLASS_FULL',
                 'EX-06a: tạo đơn mới cho lớp đầy bị từ chối');
select tests.act_as(tests.u('gv1'));
select throws_ok(format('select public.confirm_order(%L)', tests.o('o7')), 'P0001', 'CLASS_FULL',
                 'EX-06b: xác nhận đơn chờ khi lớp đầy bị từ chối');
select is(tests.t(format('select status from public.orders where id = %L', tests.o('o7'))), 'awaiting_verification',
          'EX-06b: đơn giữ nguyên chờ xác nhận');
select is((select count(*) from public.class_members where class_id = tests.u('L1') and status = 'active'), 37::bigint,
          'EX-06b: số thành viên không vượt 37');

select tests.act_as(tests.uid(8));
select is((select class_full from public.catalog_offering_availability(tests.u('C1')) where offering_id = tests.u('O2')),
          false, 'EX-07: danh mục cho thành viên đang học đăng ký dù lớp đầy');
select tests.as_postgres();
select tests.put('o8', tests.mk_order(tests.uid(8), tests.u('O2'))::text);
select tests.confirm(tests.o('o8'));
select is(tests.n(format('select count(*) from public.class_members where class_id = %L and student_id = %L',
                         tests.u('L1'), tests.sid(tests.uid(8)))), 1::bigint,
          'EX-07: vẫn đúng 1 dòng thành viên');
select is(tests.n(format($q$select count(*) from public.course_access_grants
                             where student_id = %L and source = 'purchase' and status = 'active'$q$, tests.sid(tests.uid(8)))),
          1::bigint, 'EX-07: bổ sung quyền đã mua');
select is((select count(*) from public.class_members where class_id = tests.u('L1') and status = 'active'), 37::bigint,
          'EX-07: hợp lệ kể cả khi lớp đầy, số thành viên không tăng');
select tests.as_postgres();
update public.classes set capacity = null where id = tests.u('L1');
select tests.act_as(tests.u('gv1'));
select throws_ok(format($q$insert into public.class_members (workspace_id, class_id, student_id, source)
                            values (%L, %L, %L, 'teacher')$q$, tests.u('W1'), tests.u('L1'),
                        (select id from public.students where full_name = 'HS đệm 1' limit 1)),
                 '23505', null, 'AC-03: thêm trùng một học sinh vào lớp bị chặn bởi UNIQUE (class_id, student_id)');

-- -----------------------------------------------------------------------------
-- EX-08: đổi giá chỉ áp dụng cho đơn mới
-- -----------------------------------------------------------------------------
select tests.put('o9', tests.mk_order(tests.uid(9), tests.u('O1'), null, false)::text);
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$update public.course_offerings set price_vnd = 389000 where id = %L$q$, tests.u('O1')),
                'EX-08: giáo viên đổi giá gói tự học từ 349.000 ₫ lên 389.000 ₫');
select is(tests.n(format('select price_vnd from public.orders where id = %L', tests.o('o9'))), 349000::bigint,
          'EX-08: đơn đang chờ giữ giá 349.000 ₫');
select is(tests.n(format('select price_vnd from public.orders where id = %L', tests.o('o1'))), 349000::bigint,
          'EX-08: đơn đã xác nhận không đổi');
select tests.put('o10', tests.mk_order(tests.uid(10), tests.u('O1'), null, false)::text);
select is(tests.n(format('select price_vnd from public.orders where id = %L', tests.o('o10'))), 389000::bigint,
          'EX-08: đơn tạo sau lấy giá mới 389.000 ₫');
select is(tests.n($q$select count(*) from public.audit_logs where action = 'offering.price_change'
                       and (diff ->> 'old_price_vnd') = '349000' and (diff ->> 'new_price_vnd') = '389000'$q$),
          1::bigint, 'BR-12: đổi giá được ghi nhật ký');

-- -----------------------------------------------------------------------------
-- EX-09 / AP-04: ẩn khóa học
-- -----------------------------------------------------------------------------
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$update public.courses set status = 'hidden' where id = %L$q$, tests.u('C1')), 'EX-09: giáo viên ẩn khóa C1');
select tests.act_as(tests.uid(1));
select ok(public.can_view_lesson(tests.u('Ls1')), 'EX-09: học sinh đã có quyền vẫn xem được');
select is((select count(*) from public.courses where id = tests.u('C1')), 1::bigint, 'EX-09: và vẫn thấy khóa của mình');
select tests.act_as(tests.uid(11));
select is((select count(*) from public.courses where id = tests.u('C1')), 0::bigint, 'EX-09: học sinh khác không thấy khóa ở ST-01/ST-02');
select is((select count(*) from public.lessons where course_id = tests.u('C1')), 0::bigint, 'EX-09: không thấy chương trình');
select is((select count(*) from public.catalog_offering_availability(tests.u('C1'))), 0::bigint,
          'EX-09: không trả thông tin gói thuộc khóa đã ẩn');
select throws_ok(format('select public.create_order(%L)', tests.u('O1')), 'P0001', 'COURSE_NOT_AVAILABLE',
                 'EX-09: không nhận đăng ký mới');
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$update public.courses set status = 'published' where id = %L$q$, tests.u('C1')), 'EX-09: bật lại khóa');

-- -----------------------------------------------------------------------------
-- EX-11: đã mua nhưng bị xóa khỏi lớp
-- -----------------------------------------------------------------------------
select tests.put('o12', tests.mk_order(tests.uid(12), tests.u('O2'))::text);
select tests.confirm(tests.o('o12'));
select tests.as_postgres();
insert into public.attendance (workspace_id, session_id, student_id, status)
  values (tests.u('W1'), tests.u('SS1'), tests.sid(tests.uid(12)), 'present');
select is(tests.n(format($q$select count(*) from public.course_access_grants where student_id = %L and status = 'active'$q$,
                         tests.sid(tests.uid(12)))), 2::bigint, 'EX-11: trước khi xóa có grant purchase và grant class');
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$update public.class_members set status = 'removed' where class_id = %L and student_id = %L$q$,
                       tests.u('L1'), tests.sid(tests.uid(12))), 'EX-11: giáo viên xóa học sinh khỏi lớp');
select is(tests.n(format($q$select count(*) from public.course_access_grants
                             where student_id = %L and source = 'class' and status = 'revoked' and revoke_reason = 'left_class'$q$,
                        tests.sid(tests.uid(12)))), 1::bigint, 'EX-11: quyền theo lớp bị thu hồi');
select is(tests.n(format($q$select count(*) from public.course_access_grants
                             where student_id = %L and source = 'purchase' and status = 'active'$q$, tests.sid(tests.uid(12)))),
          1::bigint, 'EX-11: quyền đã mua KHÔNG bị xóa');
select tests.act_as(tests.uid(12));
select ok(public.can_view_lesson(tests.u('Ls1')), 'EX-11: học sinh vẫn xem được nhờ quyền đã mua');
select is(tests.n(format('select count(*) from public.attendance where student_id = %L', tests.sid(tests.uid(12)))), 1::bigint,
          'EX-11: lịch sử điểm danh được giữ');

-- -----------------------------------------------------------------------------
-- EX-12 / AP-06: hoàn tiền
-- -----------------------------------------------------------------------------
select tests.put('o13', tests.mk_order(tests.uid(13), tests.u('O2'))::text);
select tests.confirm(tests.o('o13'));
select tests.act_as(tests.uid(13));
select ok(public.can_view_lesson(tests.u('Ls1')), 'EX-12: trước hoàn tiền xem được');
select tests.act_as(tests.u('gv1'));
select is((public.record_refund(tests.o('o13'), 497000, true, 'Học sinh chuyển trường'))->>'status', 'refunded',
          'EX-12a: hoàn toàn phần 497.000 ₫');
select is(tests.t(format('select status from public.orders where id = %L', tests.o('o13'))), 'refunded', 'EX-12a: đơn refunded');
select is(tests.n(format('select count(*) from public.refunds where order_id = %L', tests.o('o13'))), 1::bigint, 'EX-12a: 1 dòng REFUNDS');
select is(tests.n(format($q$select count(*) from public.course_access_grants
                             where order_id = %L and status = 'revoked' and revoke_reason = 'refund'$q$, tests.o('o13'))),
          1::bigint, 'EX-12a: grant của đơn bị thu hồi (refund)');
select tests.act_as(tests.uid(13));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'EX-12a: học sinh mở bài bị từ chối (thôi lớp kéo theo quyền theo lớp)');
select tests.act_as(tests.u('gv1'));
select is(tests.n(format($q$select count(*) from public.audit_logs where action = 'order.refund' and entity_id = %L$q$, tests.o('o13'))),
          1::bigint, 'EX-12a: có nhật ký');

select tests.put('o14', tests.mk_order(tests.uid(14), tests.u('O2'))::text);
select tests.confirm(tests.o('o14'));
select tests.act_as(tests.u('gv1'));
select is((public.record_refund(tests.o('o14'), 148000, false, 'Hoàn một phần'))->>'status', 'partially_refunded',
          'EX-12b: hoàn một phần 148.000 ₫');
select tests.act_as(tests.uid(14));
select ok(public.can_view_lesson(tests.u('Ls1')), 'EX-12b: hoàn một phần thì giữ quyền');
select tests.act_as(tests.u('gv1'));
select throws_ok(format('select public.record_refund(%L, 400000)', tests.o('o14')), 'P0001', 'REFUND_EXCEEDS_PAID',
                 'EX-12b: tổng hoàn không vượt 497.000 ₫');
select is((public.record_refund(tests.o('o14'), 349000))->>'status', 'refunded', 'EX-12b: hoàn nốt 349.000 ₫ thì thành refunded');
select tests.act_as(tests.uid(14));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'EX-12b: hoàn toàn phần thì thu hồi quyền');

-- Máy trạng thái đơn chặn bước chuyển sai, kể cả từ vai đặc quyền
select tests.as_postgres();
select throws_ok(format($q$update public.orders set status = 'pending_payment' where id = %L$q$, tests.o('o13')),
                 'P0001', 'INVALID_STATE', 'PRD 9.1: không quay lại từ refunded');
select throws_ok(format($q$update public.orders set status = 'confirmed' where id = %L$q$, tests.o('o9')),
                 'P0001', 'INVALID_STATE', 'PRD 9.1: không nhảy từ pending_payment sang confirmed');
select tests.act_as(tests.uid(9));
select lives_ok(format('select public.cancel_order(%L)', tests.o('o9')), 'PRD 9.1: học sinh hủy đơn của mình khi pending_payment');
select tests.act_as(tests.uid(2));
select throws_ok(format('select public.cancel_order(%L)', tests.o('o2')), 'P0001', 'INVALID_STATE',
                 'PRD 6: học sinh chỉ hủy được đơn pending_payment');
select tests.as_postgres();
update public.orders set expires_at = now() - interval '1 hour' where id = tests.o('o10');
select is(public.expire_pending_orders(), 1, 'PRD 9.1: đơn pending_payment quá hạn tự hủy');

-- -----------------------------------------------------------------------------
-- EX-13: tải video thất bại -> bài học giữ nháp, không bao giờ có bài published thiếu video ready
-- -----------------------------------------------------------------------------
select tests.as_postgres();
insert into public.lessons (id, workspace_id, course_id, section_id, title)
  values (tests.u('Ls3'), tests.u('W1'), tests.u('C1'), tests.u('S1'), 'Bài 3');
do $$
declare v uuid;
begin
  insert into public.lesson_assets (workspace_id, lesson_id, kind, duration_sec, storage_key)
    values (tests.u('W1'), tests.u('Ls3'), 'video', 300, 'w1/ls3.mp4') returning id into v;
  perform tests.put('a3', v::text);
end $$;
select tests.act_as(tests.u('gv1'));
select throws_ok(format($q$update public.lessons set status = 'published' where id = %L$q$, tests.u('Ls3')),
                 'P0001', 'LESSON_ASSET_NOT_READY', 'EX-13: video đang tải thì chưa xuất bản được');
select tests.as_postgres();
update public.lesson_assets set status = 'failed' where id = tests.o('a3');
select tests.act_as(tests.u('gv1'));
select throws_ok(format($q$update public.lessons set status = 'published' where id = %L$q$, tests.u('Ls3')),
                 'P0001', 'LESSON_ASSET_NOT_READY', 'EX-13: tải lỗi thì bài giữ nháp, nút xuất bản bị khóa');
select lives_ok(format($q$update public.lesson_assets set retired_at = now() where id = %L$q$, tests.o('a3')),
                'EX-13: giáo viên bỏ qua asset lỗi (Tải lại)');
select throws_ok(format($q$update public.lessons set status = 'published' where id = %L$q$, tests.u('Ls3')),
                 'P0001', 'LESSON_HAS_NO_ASSET', 'EX-13: chưa có asset ready thì vẫn không xuất bản được');
select lives_ok(format($q$insert into public.lesson_assets (workspace_id, lesson_id, kind, duration_sec, storage_key)
                           values (%L, %L, 'video', 300, 'w1/ls3-retry.mp4')$q$, tests.u('W1'), tests.u('Ls3')),
                'EX-13: tải lại tạo asset mới');
select tests.as_postgres();
update public.lesson_assets set status = 'ready'
 where lesson_id = tests.u('Ls3') and retired_at is null;
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$update public.lessons set status = 'published' where id = %L$q$, tests.u('Ls3')),
                'EX-13: asset mới ready thì xuất bản được');
select is(tests.n($q$select count(*) from public.lessons l where l.status = 'published'
                       and not exists (select 1 from public.lesson_assets a
                                        where a.lesson_id = l.id and a.status = 'ready' and a.retired_at is null)$q$),
          0::bigint, 'EX-13: không có bài published nào thiếu asset ready');

-- -----------------------------------------------------------------------------
-- EX-10: xóa bài học khi học sinh đang học
-- -----------------------------------------------------------------------------
select tests.as_postgres();
do $$
declare i int; v uuid;
begin
  for i in 1 .. 12 loop
    insert into public.students (workspace_id, full_name) values (tests.u('W1'), 'HS đang học ' || i) returning id into v;
    insert into public.lesson_progress (workspace_id, student_id, lesson_id, status)
      values (tests.u('W1'), v, tests.u('Ls2'), 'in_progress');
  end loop;
end $$;
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$update public.lessons set deleted_at = now() where id = %L$q$, tests.u('Ls2')), 'EX-10: xóa bài Ls-2 (xóa mềm)');
select is(tests.n($q$select (diff ->> 'students_with_progress')::bigint from public.audit_logs where action = 'lesson.delete'$q$),
          12::bigint, 'EX-10: nhật ký ghi rõ 12 học sinh có tiến độ bị ảnh hưởng');
select is(tests.n(format('select count(*) from public.lesson_progress where lesson_id = %L', tests.u('Ls2'))), 12::bigint,
          'EX-10: dòng tiến độ được giữ lại');
select tests.act_as(tests.u('hsa'));
select ok(not public.can_view_lesson(tests.u('Ls2')), 'EX-10: học sinh không còn mở được bài đã xóa');
select is((select count(*) from public.lessons where id = tests.u('Ls2')), 0::bigint, 'EX-10: bài đã xóa biến khỏi danh sách');
select ok(tests.n($q$select count(*) from public.audit_logs where action = 'lesson.hide'$q$) >= 1, 'BR-12: ẩn bài có nhật ký');

-- -----------------------------------------------------------------------------
-- EX-14 / BR-10: nhiều thiết bị, không cộng trùng thời gian xem
-- -----------------------------------------------------------------------------
select tests.act_as(tests.u('hsa'));
select is((public.record_watch_segment(tests.u('Ls1'), tests.u('A1'), 0, 617, 'dev-1'))->>'watched_sec_unique', '617',
          'EX-14: thiết bị 1 báo đoạn 0 đến 617 giây');
select is((public.record_watch_segment(tests.u('Ls1'), tests.u('A1'), 301, 893, 'dev-2'))->>'watched_sec_unique', '893',
          'EX-14: thiết bị 2 báo 301 đến 893 giây, thời gian duy nhất là 893 (không phải 1.209)');
select is(tests.n(format('select watched_sec_unique from public.lesson_progress where student_id = %L and lesson_id = %L',
                         tests.u('sa'), tests.u('Ls1'))), 893::bigint, 'EX-14: tiến độ lưu 893 giây');
select is(tests.n(format('select last_position_sec from public.lesson_progress where student_id = %L and lesson_id = %L',
                         tests.u('sa'), tests.u('Ls1'))), 893::bigint, 'EX-14: vị trí xem dở theo đoạn mới nhất');
select is(tests.n(format('select count(*) from public.video_watch_segments where student_id = %L', tests.u('sa'))), 2::bigint,
          'EX-14: ghi nhận cả hai phiên xem');
select is(tests.t(format('select status from public.lesson_progress where student_id = %L and lesson_id = %L',
                         tests.u('sa'), tests.u('Ls1'))), 'in_progress', 'BR-10: 893/1254 giây chưa hoàn thành');
select throws_ok(format('select public.record_watch_segment(%L, %L, 1200, 1300)', tests.u('Ls1'), tests.u('A1')),
                 'P0001', 'INVALID_SEGMENT', 'BR-10: đoạn vượt độ dài video bị từ chối');
select throws_ok(format('select public.record_watch_segment(%L, %L, 500, 500)', tests.u('Ls1'), tests.u('A1')),
                 'P0001', 'INVALID_SEGMENT', 'BR-10: đoạn rỗng bị từ chối');
select throws_ok(format('select public.record_watch_segment(%L, %L, 0, 1000)', tests.u('Ls1'), tests.u('A1')),
                 'P0001', 'INVALID_SEGMENT', 'BR-10: một đoạn dài bất thường bị từ chối');
select is((public.record_watch_segment(tests.u('Ls1'), tests.u('A1'), 893, 1154, 'dev-1'))->>'status', 'completed',
          'BR-10: hợp 0 đến 1154 giây đạt ngưỡng 0,92 x 1254 = 1153,68 thì hoàn thành');
select tests.act_as(tests.uid(30));
select throws_ok(format('select public.record_watch_segment(%L, %L, 0, 30)', tests.u('Ls1'), tests.u('A1')),
                 'P0001', 'FORBIDDEN', 'BR-10: không có quyền thì không ghi được tiến độ');
select tests.act_as(tests.u('gv1'));
select is((public.record_watch_segment(tests.u('Ls1'), tests.u('A1'), 0, 30))->>'error', 'NOT_A_STUDENT',
          'BR-10: giáo viên xem trước không sinh tiến độ');
select ok(tests.visible_rows('lesson_progress', 'true') > 0 and tests.visible_rows('attendance', 'true') > 0,
          'AC-10: giáo viên xem được tiến độ bài học và chuyên cần ở hai nguồn riêng');

-- -----------------------------------------------------------------------------
-- AC-02 / AC-03 / D-03 / BR-09 / EX-15: mã mời, liên kết tài khoản, thu hồi
-- -----------------------------------------------------------------------------
select tests.act_as(tests.u('gv1'));
select tests.put('code1', public.create_invite_code(tests.u('L1')));
select matches(tests.get('code1'), '^[0-9A-HJKMNP-TV-Z]{8}$', 'BR-09: mã mời 8 ký tự Crockford');
select tests.as_postgres();
select is((select count(distinct app.random_code(8)) from generate_series(1, 400)), 400::bigint,
          'BR-09: 400 mã sinh ra không trùng nhau');
select is((select count(*) from generate_series(1, 400) where app.random_code(8) !~ '^[0-9A-HJKMNP-TV-Z]{8}$'), 0::bigint,
          'BR-09: mọi mã đều thuộc bảng ký tự hợp lệ');

-- Case A: tài khoản mới, lớp auto -> tạo hồ sơ và vào lớp
select tests.act_as(tests.uid(20));
select is((public.redeem_invite_code(tests.get('code1')))->>'result', 'joined', 'AC-02: nhập mã hợp lệ thì tham gia đúng lớp');
select is(tests.n(format($q$select count(*) from public.class_members
                             where class_id = %L and student_id = %L and status = 'active' and source = 'code'$q$,
                        tests.u('L1'), tests.sid(tests.uid(20)))), 1::bigint, 'AC-02: thành viên active, nguồn code');
select is((public.redeem_invite_code(tests.get('code1')))->>'error', 'ALREADY_MEMBER', 'AC-03: nhập lại thì bị chặn');
select is(tests.n(format('select count(*) from public.class_members where student_id = %L', tests.sid(tests.uid(20)))), 1::bigint,
          'AC-03: không tạo thành viên trùng');
select ok(public.can_view_lesson(tests.u('Ls1')), 'AP-05: vào lớp thì có quyền theo lớp (khóa đã gắn vào lớp)');

-- Case B: email ĐÃ XÁC MINH khớp hồ sơ giáo viên nhập sẵn -> liên kết, không tạo trùng
select tests.as_postgres();
insert into public.students (workspace_id, full_name, email) values (tests.u('W1'), 'Nguyễn Văn B', 'u21@t.test');
select tests.act_as(tests.uid(21));
select is((public.redeem_invite_code(tests.get('code1')))->>'result', 'joined', 'D-03: email xác minh khớp thì vào lớp');
select is(tests.n($q$select count(*) from public.students where workspace_id = 'a0000000-0000-4000-8000-000000000006' and lower(email) = 'u21@t.test'$q$),
          1::bigint, 'D-03: liên kết vào hồ sơ có sẵn, không tạo hồ sơ trùng');
select is(tests.t($q$select user_id::text from public.students where full_name = 'Nguyễn Văn B'$q$), tests.uid(21)::text,
          'D-03: hồ sơ được liên kết đúng tài khoản');

-- Case B2: email CHƯA xác minh thì không được chiếm hồ sơ
select tests.as_postgres();
insert into public.students (workspace_id, full_name, email) values (tests.u('W1'), 'Trần Thị C', 'u22@t.test');
select tests.act_as(tests.uid(22));
select is((public.redeem_invite_code(tests.get('code1')))->>'result', 'joined', 'D-03: email chưa xác minh vẫn vào lớp auto (bằng hồ sơ mới)');
select is(tests.t($q$select user_id::text from public.students where full_name = 'Trần Thị C'$q$), null,
          'D-03: nhưng KHÔNG chiếm hồ sơ giáo viên nhập sẵn');

-- -----------------------------------------------------------------------------
-- D-07: tài khoản giáo viên không đóng vai học sinh
-- -----------------------------------------------------------------------------
select tests.act_as(tests.u('gv1'));
select tests.put('codeT', public.create_invite_code(tests.u('L2')));           -- lớp approval, để thử cả hai chế độ
select tests.put('uses_before', tests.t(format($q$select used_count::text from public.invite_codes where code = %L$q$, tests.get('code1'))));
select throws_ok(format('select public.create_order(%L)', tests.u('O1')), 'P0001', 'TEACHER_CANNOT_BE_STUDENT',
                 'D-07: giáo viên không mua khóa của chính mình');
select tests.act_as(tests.u('gv2'));
select throws_ok(format('select public.create_order(%L)', tests.u('O1')), 'P0001', 'TEACHER_CANNOT_BE_STUDENT',
                 'D-07: giáo viên không mua khóa của workspace khác');
select is((public.redeem_invite_code(tests.get('code1')))->>'error', 'TEACHER_CANNOT_BE_STUDENT',
          'D-07: giáo viên không nhập mã lớp auto của workspace khác');
select is((public.redeem_invite_code(tests.get('codeT')))->>'error', 'TEACHER_CANNOT_BE_STUDENT',
          'D-07: giáo viên không nhập mã lớp approval (không tạo được yêu cầu chờ duyệt)');
select is(tests.n(format('select count(*) from public.students where user_id = %L', tests.u('gv2'))), 0::bigint,
          'D-07: không có hồ sơ học sinh nào gắn với tài khoản giáo viên');
select is(tests.n(format('select count(*) from public.join_requests where user_id = %L', tests.u('gv2'))), 0::bigint,
          'D-07: không có yêu cầu tham gia nào từ tài khoản giáo viên');
select is(tests.n(format('select count(*) from public.orders where buyer_user_id = %L', tests.u('gv2'))), 0::bigint,
          'D-07: không có đơn hàng nào của tài khoản giáo viên');
select is(tests.t(format($q$select used_count::text from public.invite_codes where code = %L$q$, tests.get('code1'))),
          tests.get('uses_before'), 'D-07: mã mời không bị tính thêm lượt dùng');

-- Tầng trigger: chặn cả khi đi đường vòng (postgres/service_role)
select tests.as_postgres();
select throws_ok(format($q$insert into public.students (workspace_id, user_id, full_name) values (%L, %L, 'GV giả học sinh')$q$,
                        tests.u('W1'), tests.u('gv2')),
                 'P0001', 'TEACHER_CANNOT_BE_STUDENT', 'D-07: trigger chặn gán tài khoản giáo viên vào hồ sơ học sinh (INSERT)');
select throws_ok(format($q$update public.students set user_id = %L where id = %L$q$, tests.u('gv2'), tests.u('sx')),
                 'P0001', 'TEACHER_CANNOT_BE_STUDENT', 'D-07: trigger chặn liên kết hồ sơ có sẵn với tài khoản giáo viên (UPDATE)');
select throws_ok(format($q$insert into public.join_requests (workspace_id, class_id, user_id) values (%L, %L, %L)$q$,
                        tests.u('W1'), tests.u('L2'), tests.u('gv2')),
                 'P0001', 'TEACHER_CANNOT_BE_STUDENT', 'D-07: trigger chặn yêu cầu tham gia từ tài khoản giáo viên');
select throws_ok(format($q$insert into public.orders (workspace_id, offering_id, student_id, buyer_user_id, price_vnd, transfer_code)
                            values (%L, %L, %L, %L, 1, 'CHT7')$q$, tests.u('W1'), tests.u('O1'), tests.u('sa'), tests.u('gv2')),
                 'P0001', 'TEACHER_CANNOT_BE_STUDENT', 'D-07: trigger chặn đơn hàng đứng tên tài khoản giáo viên');
select lives_ok(format($q$update public.students set user_id = null where id = %L$q$, tests.u('sx')),
                'D-07: gỡ liên kết (user_id null) vẫn được phép');

-- Tài khoản học sinh không bị ảnh hưởng
select tests.act_as(tests.uid(42));
select lives_ok(format('select public.create_order(%L)', tests.u('O1')), 'D-07: tài khoản học sinh vẫn mua bình thường');

-- Case C: chỉ khớp SĐT -> luôn chờ duyệt
select tests.as_postgres();
insert into public.students (workspace_id, full_name, phone) values (tests.u('W1'), 'Lê Văn D', '090-512-3457');
update public.users set phone = '0905123457' where id = tests.uid(23);
select tests.act_as(tests.uid(23));
select is((public.redeem_invite_code(tests.get('code1')))->>'result', 'pending', 'D-03: chỉ khớp SĐT thì chờ giáo viên duyệt');
select is(tests.t(format($q$select match_basis from public.join_requests where user_id = %L$q$, tests.uid(23))), 'phone',
          'D-03: yêu cầu ghi rõ căn cứ khớp là SĐT');
select is(tests.t($q$select user_id::text from public.students where full_name = 'Lê Văn D'$q$), null, 'D-03: hồ sơ chưa bị liên kết');
select tests.put('req23', tests.t(format($q$select id::text from public.join_requests where user_id = %L$q$, tests.uid(23))));
select tests.act_as(tests.u('gv1'));
select is((public.decide_join_request(tests.o('req23'), true))->>'result', 'approved', 'D-03: giáo viên duyệt');
select is(tests.t($q$select user_id::text from public.students where full_name = 'Lê Văn D'$q$), tests.uid(23)::text,
          'D-03: duyệt xong mới liên kết hồ sơ');
select is(tests.n(format($q$select count(*) from public.class_members where class_id = %L and student_id = %L and status = 'active'$q$,
                         tests.u('L1'), (select id from public.students where full_name = 'Lê Văn D'))), 1::bigint,
          'D-03: và vào lớp');
select throws_ok(format('select public.decide_join_request(%L, true)', tests.o('req23')), 'P0001', 'INVALID_STATE',
                 'duyệt lại yêu cầu đã xử lý bị từ chối');

-- Case D: lớp approval, nhập hai lần vẫn một yêu cầu chờ; giáo viên từ chối
select tests.act_as(tests.u('gv1'));
select tests.put('code2', public.create_invite_code(tests.u('L2')));
select tests.act_as(tests.uid(24));
select is((public.redeem_invite_code(tests.get('code2')))->>'result', 'pending', 'lớp approval: vào hàng chờ duyệt');
select is((public.redeem_invite_code(tests.get('code2')))->>'result', 'pending', 'lớp approval: nhập lại vẫn là yêu cầu cũ');
select is(tests.n(format($q$select count(*) from public.join_requests where user_id = %L and status = 'pending'$q$, tests.uid(24))),
          1::bigint, 'AC-03: chỉ có một yêu cầu chờ');
select tests.put('req24', tests.t(format($q$select id::text from public.join_requests where user_id = %L$q$, tests.uid(24))));
select tests.act_as(tests.u('gv1'));
select is((public.decide_join_request(tests.o('req24'), false))->>'result', 'rejected', 'giáo viên từ chối yêu cầu');
select is(tests.n(format('select count(*) from public.class_members where student_id = %L', coalesce(tests.sid(tests.uid(24)), gen_random_uuid()))),
          0::bigint, 'bị từ chối thì không vào lớp');

-- Case E / EX-15: mã bị lộ, giáo viên thu hồi
select tests.act_as(tests.uid(26));
select is((public.redeem_invite_code(tests.get('code2')))->>'result', 'pending', 'EX-15: yêu cầu chờ tạo từ mã cũ');
select tests.act_as(tests.u('gv1'));
select tests.put('code2id', tests.t(format($q$select id::text from public.invite_codes where code = %L$q$, tests.get('code2'))));
select lives_ok(format($q$select public.revoke_invite_code(%L, 'Mã bị đăng lên nhóm công khai')$q$, tests.o('code2id')),
                'EX-15: giáo viên thu hồi mã');
select tests.put('code3', public.create_invite_code(tests.u('L2')));
select isnt(tests.get('code3'), tests.get('code2'), 'EX-15: tạo mã mới khác mã cũ');
select is(tests.t(format('select status from public.invite_codes where id = %L', tests.o('code2id'))), 'revoked', 'EX-15: mã cũ revoked');
select tests.act_as(tests.uid(27));
select is((public.redeem_invite_code(tests.get('code2')))->>'error', 'INVALID_CODE', 'EX-15: nhập mã cũ báo mã không hợp lệ');
select is(tests.n(format('select count(*) from public.join_requests where user_id = %L', tests.uid(27))), 0::bigint,
          'EX-15: không tạo yêu cầu từ mã đã thu hồi');
select is(tests.t(format($q$select status from public.join_requests where user_id = %L$q$, tests.uid(26))), 'pending',
          'EX-15: yêu cầu chờ cũ giữ nguyên để giáo viên quyết định (UI gắn cờ mã đã thu hồi)');
select is(tests.t(format($q$select cm.status from public.class_members cm where cm.student_id = %L$q$, tests.sid(tests.uid(20)))), 'active',
          'EX-15: thành viên đã vào không bị ảnh hưởng');
select is((public.redeem_invite_code(tests.get('code3')))->>'result', 'pending', 'EX-15: mã mới dùng được');
select tests.act_as(tests.u('gv1'));
select is(tests.n(format($q$select count(*) from public.audit_logs where action = 'invite_code.revoke' and entity_id = %L$q$,
                         tests.o('code2id'))), 1::bigint, 'BR-12: thu hồi mã có nhật ký');
select tests.act_as(tests.u('gv2'));
select throws_ok(format('select public.create_invite_code(%L)', tests.u('L1')), 'P0001', 'FORBIDDEN',
                 'giáo viên khác không tạo được mã cho lớp của người khác');

-- Case F: giới hạn thử mã (BR-09)
select tests.act_as(tests.uid(28));
select is((public.redeem_invite_code('ZZZZZZZZ'))->>'error', 'INVALID_CODE', 'BR-09: mã sai lần 1')
  from generate_series(1, 7);
select is((public.redeem_invite_code(tests.get('code1')))->>'error', 'TOO_MANY_ATTEMPTS',
          'BR-09: sau 7 lần sai trong 15 phút thì khóa tạm, kể cả mã đúng');
select is(tests.n(format('select count(*) from public.invite_attempts where user_id = %L', tests.uid(28))), 7::bigint,
          'BR-09: các lần thử sai được ghi (không bị rollback)');

-- Case G: mã giới hạn lượt dùng
select tests.act_as(tests.u('gv1'));
select tests.put('code4', public.create_invite_code(tests.u('L1'), 1));
select tests.act_as(tests.uid(31));
select is((public.redeem_invite_code(tests.get('code4')))->>'result', 'joined', 'max_uses: lượt dùng duy nhất');
select tests.act_as(tests.uid(32));
select is((public.redeem_invite_code(tests.get('code4')))->>'error', 'INVALID_CODE', 'max_uses: hết lượt thì mã hết hiệu lực');

-- Case H: từng bị xóa khỏi lớp thì phải được duyệt lại
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$update public.class_members set status = 'removed' where student_id = %L$q$, tests.sid(tests.uid(20))),
                'giáo viên xóa uid20 khỏi lớp');
select tests.act_as(tests.uid(20));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'AP-05: rời lớp thì mất quyền theo lớp');
select is((public.redeem_invite_code(tests.get('code1')))->>'result', 'pending', 'người từng bị xóa không tự quay lại bằng mã');

-- Case I: lớp auto đầy
select tests.as_postgres();
update public.classes set capacity = (select count(*) from public.class_members where class_id = tests.u('L1') and status = 'active')
 where id = tests.u('L1');
select tests.act_as(tests.uid(33));
select is((public.redeem_invite_code(tests.get('code1')))->>'error', 'CLASS_FULL', 'BR-05: lớp đầy thì nhập mã không vào được');
select tests.as_postgres();
update public.classes set capacity = null where id = tests.u('L1');
select tests.act_as(tests.u('gv1'));
select throws_ok(format($q$insert into public.class_members (workspace_id, class_id, student_id, source)
                            values (%L, %L, %L, 'teacher')$q$, tests.u('W1'), tests.u('L1'),
                        (select id from public.students where full_name = 'HS đệm 1' limit 1)),
                 '23505', null, 'AC-03: thêm trùng một học sinh vào lớp bị chặn bởi UNIQUE (class_id, student_id)');

-- Case J: lớp đã lưu trữ
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$update public.classes set status = 'archived' where id = %L$q$, tests.u('L2')), 'AP-07: lưu trữ lớp 11B');
select tests.act_as(tests.uid(34));
select is((public.redeem_invite_code(tests.get('code3')))->>'error', 'INVALID_CODE', 'AP-07: mã của lớp đã lưu trữ không dùng được');

-- -----------------------------------------------------------------------------
-- AP-09 / BR-12: cấp và thu hồi quyền thủ công, xuất dữ liệu
-- -----------------------------------------------------------------------------
select tests.as_postgres();
insert into public.students (workspace_id, user_id, full_name) values (tests.u('W1'), tests.uid(41), 'HS học bổng');
select tests.act_as(tests.uid(41));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'AP-09: trước khi cấp thì chưa xem được');
select tests.act_as(tests.u('gv1'));
select throws_ok(format($q$select public.grant_course_access_manual(%L, %L, '  ')$q$, tests.sid(tests.uid(41)), tests.u('C1')),
                 'P0001', 'REASON_REQUIRED', 'AP-09: cấp thủ công bắt buộc lý do');
select throws_ok(format($q$select public.grant_course_access_manual(%L, %L, 'thử')$q$, tests.sid(tests.uid(41)), tests.u('CX')),
                 'P0001', 'WORKSPACE_MISMATCH', 'AP-09: không cấp quyền khóa của workspace khác');
select lives_ok(format($q$select public.grant_course_access_manual(%L, %L, 'Học bổng kỳ 2', now() + interval '97 days')$q$,
                       tests.sid(tests.uid(41)), tests.u('C1')), 'AP-09: cấp thủ công có hạn');
select tests.act_as(tests.uid(41));
select ok(public.can_view_lesson(tests.u('Ls1')), 'AP-09: sau khi cấp thì xem được');
select tests.act_as(tests.u('gv1'));
select tests.put('mgrant', tests.t(format($q$select id::text from public.course_access_grants
                                             where student_id = %L and source = 'manual'$q$, tests.sid(tests.uid(41)))));
select throws_ok(format($q$select public.revoke_course_access(%L, '')$q$, tests.o('mgrant')),
                 'P0001', 'REASON_REQUIRED', 'AP-09: thu hồi thủ công bắt buộc lý do');
select lives_ok(format($q$select public.revoke_course_access(%L, 'Hết học bổng')$q$, tests.o('mgrant')), 'AP-09: thu hồi thủ công');
select tests.act_as(tests.uid(41));
select ok(not public.can_view_lesson(tests.u('Ls1')), 'AP-09: thu hồi xong thì mất quyền');
select tests.act_as(tests.u('gv1'));
select is(tests.n($q$select count(*) from public.audit_logs where action in ('grant.manual', 'grant.revoke')$q$), 2::bigint,
          'BR-12: cấp và thu hồi thủ công đều có nhật ký');
select lives_ok(format('select public.log_student_export(%L, 37)', tests.u('W1')), 'BR-12: ghi nhật ký xuất dữ liệu học sinh');
select is(tests.n($q$select (diff ->> 'row_count')::bigint from public.audit_logs where action = 'export.students'$q$), 37::bigint,
          'BR-12: nhật ký xuất ghi đúng số dòng');
select tests.act_as(tests.u('gv2'));
select throws_ok(format('select public.log_student_export(%L, 1)', tests.u('W1')), 'P0001', 'FORBIDDEN',
                 'BR-12: giáo viên khác không ghi/xuất dữ liệu workspace này');

-- -----------------------------------------------------------------------------
-- AP-07 / AC-11: lưu trữ lớp không làm mất lịch sử, không thu hồi quyền
-- -----------------------------------------------------------------------------
select tests.act_as(tests.u('gv1'));
select lives_ok(format($q$update public.classes set status = 'archived' where id = %L$q$, tests.u('L1')), 'AP-07: lưu trữ lớp 10A');
select is(tests.t(format('select status from public.course_offerings where id = %L', tests.u('O2'))), 'closed',
          'AP-07: gói theo lớp liên kết chuyển closed');
select ok(tests.t(format('select archived_at::text from public.classes where id = %L', tests.u('L1'))) is not null,
          'AP-07: ghi nhận thời điểm lưu trữ');
select throws_ok(format($q$insert into public.class_sessions (workspace_id, class_id, title, starts_at, ends_at)
                            values (%L, %L, 'x', now(), now() + interval '1 hour')$q$, tests.u('W1'), tests.u('L1')),
                 'P0001', 'CLASS_ARCHIVED', 'AP-07: không tạo buổi học mới');
select throws_ok(format($q$insert into public.class_members (workspace_id, class_id, student_id, source)
                            values (%L, %L, %L, 'teacher')$q$, tests.u('W1'), tests.u('L1'), tests.u('sx')),
                 'P0001', 'CLASS_ARCHIVED', 'AP-07: không thêm thành viên mới');
select throws_ok(format('select public.create_invite_code(%L)', tests.u('L1')), 'P0001', 'CLASS_ARCHIVED',
                 'AP-07: không tạo mã mới');
select tests.act_as(tests.uid(12));
select ok(public.can_view_lesson(tests.u('Ls1')), 'AP-07: quyền đã mua không bị thu hồi khi lưu trữ lớp');
select tests.as_postgres();
select is((select count(*) from public.attendance where workspace_id = tests.u('W1')), 3::bigint,
          'AC-11: lịch sử điểm danh còn nguyên sau khi lưu trữ');
select is((select count(*) from public.lesson_progress where lesson_id = tests.u('Ls1')), 2::bigint,
          'AC-11: tiến độ còn nguyên sau khi lưu trữ');
select * from finish();
rollback;
