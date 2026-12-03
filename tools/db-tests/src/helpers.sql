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
