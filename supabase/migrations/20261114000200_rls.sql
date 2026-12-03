-- =============================================================================
-- ClassHub — Migration 2/3: RLS (PRD mục 3, 6, 7)
--
-- NGUYÊN TẮC
--  1. Mặc định từ chối: thu hết quyền của anon/authenticated rồi cấp lại từng bảng.
--  2. Các bảng liên quan tiền, quyền học, tiến độ, nhật ký là CHỈ ĐỌC qua REST.
--     Mọi thay đổi đi qua hàm nghiệp vụ SECURITY DEFINER ở migration 3 (BR-01, BR-03).
--  3. Ở bảng cho phép ghi, quyền theo CỘT: cột hệ thống (user_id của hồ sơ, source của
--     thành viên, status video...) không cấp cho authenticated.
--  4. Quản trị viên nền tảng KHÔNG có policy nào: truy cập hỗ trợ đi qua cổng riêng (BR-08).
--  5. Hàm trợ giúp là SECURITY DEFINER + search_path rỗng để policy không đệ quy và
--     không bị tấn công qua search_path.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Quyền nền
-- -----------------------------------------------------------------------------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;       -- hàm tạo sau này không tự mở cho mọi người

revoke all on schema app from public, anon;
grant usage on schema app    to authenticated;       -- cần để policy gọi được hàm trợ giúp
grant usage on schema public to anon, authenticated;

revoke execute on all functions in schema app from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Hàm trợ giúp cho policy
-- -----------------------------------------------------------------------------
create or replace function app.is_workspace_owner(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspaces w
                 where w.id = p_workspace_id and w.owner_user_id = auth.uid())
$$;

create or replace function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users u where u.id = auth.uid() and u.platform_role = 'admin')
$$;

create or replace function app.is_my_student(p_student_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.students s
                 where s.id = p_student_id and s.user_id = auth.uid())
$$;

create or replace function app.is_active_member_of_class(p_class_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.class_members cm
    join public.students s on s.id = cm.student_id
    where cm.class_id = p_class_id and cm.status = 'active' and s.user_id = auth.uid())
$$;

-- AP-01: quyền xem = có grant active còn hạn
create or replace function app.has_course_access(p_course_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.course_access_grants g
    join public.students s on s.id = g.student_id
    where g.course_id = p_course_id
      and s.user_id = auth.uid()
      and g.status = 'active'
      and (g.expires_at is null or g.expires_at > now()))
$$;

-- Gói đang mở bán: đang on_sale, trong khung thời gian, khóa published, lớp (nếu có) còn hoạt động
create or replace function app.offering_is_open(p_offering_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.course_offerings o
    join public.courses c on c.id = o.course_id
    where o.id = p_offering_id
      and o.status = 'on_sale'
      and (o.sale_starts_at is null or o.sale_starts_at <= now())
      and (o.sale_ends_at   is null or o.sale_ends_at   >  now())
      and c.status = 'published' and c.deleted_at is null
      and (o.class_id is null or exists (
            select 1 from public.classes k
            where k.id = o.class_id and k.status = 'active' and k.deleted_at is null)))
$$;

create or replace function app.course_is_listed(p_course_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.course_offerings o
                 where o.course_id = p_course_id and app.offering_is_open(o.id))
$$;

-- Người không phải chủ đọc được cấu trúc khóa nếu khóa đang được bán công khai HOẶC họ có quyền (kể cả khi khóa bị ẩn, AP-04)
create or replace function app.course_readable(p_course_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.courses c
    where c.id = p_course_id and c.deleted_at is null
      and (app.course_is_listed(c.id) or app.has_course_access(c.id)))
$$;

create or replace function app.workspace_is_visible(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.courses c
                 where c.workspace_id = p_workspace_id and app.course_is_listed(c.id))
      or exists (select 1 from public.students s
                 where s.workspace_id = p_workspace_id and s.user_id = auth.uid())
$$;

create or replace function app.owns_order(p_order_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders o
                 join public.students s on s.id = o.student_id
                 where o.id = p_order_id and s.user_id = auth.uid())
$$;

create or replace function app.has_order_for_offering(p_offering_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders o
                 join public.students s on s.id = o.student_id
                 where o.offering_id = p_offering_id and s.user_id = auth.uid())
$$;

grant execute on function
  app.is_workspace_owner(uuid), app.is_platform_admin(), app.is_my_student(uuid),
  app.is_active_member_of_class(uuid), app.has_course_access(uuid), app.offering_is_open(uuid),
  app.course_is_listed(uuid), app.course_readable(uuid), app.workspace_is_visible(uuid),
  app.owns_order(uuid), app.has_order_for_offering(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- Bật RLS trên mọi bảng
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- users: chỉ đọc/sửa hồ sơ của chính mình; không tự đổi platform_role
-- -----------------------------------------------------------------------------
create policy users_select_self on public.users for select to authenticated using (id = auth.uid());
create policy users_update_self on public.users for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
grant select on public.users to authenticated;
grant update (full_name, phone) on public.users to authenticated;

-- -----------------------------------------------------------------------------
-- workspaces
-- -----------------------------------------------------------------------------
create policy ws_select on public.workspaces for select to authenticated
  using (owner_user_id = auth.uid() or app.workspace_is_visible(id));
create policy ws_insert on public.workspaces for insert to authenticated
  with check (owner_user_id = auth.uid());
create policy ws_update on public.workspaces for update to authenticated
  using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
grant select on public.workspaces to authenticated;
grant insert (owner_user_id, name, slug) on public.workspaces to authenticated;
grant update (name, slug) on public.workspaces to authenticated;

-- -----------------------------------------------------------------------------
-- students: giáo viên thấy học sinh của workspace mình; học sinh chỉ thấy hồ sơ của mình.
-- user_id KHÔNG ghi được từ REST: liên kết tài khoản chỉ qua redeem_invite_code / decide_join_request.
-- -----------------------------------------------------------------------------
create policy students_select on public.students for select to authenticated
  using (user_id = auth.uid() or app.is_workspace_owner(workspace_id));
create policy students_insert on public.students for insert to authenticated
  with check (app.is_workspace_owner(workspace_id));
create policy students_update on public.students for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.students to authenticated;
grant insert (workspace_id, full_name, email, phone, student_code, status) on public.students to authenticated;
grant update (full_name, email, phone, student_code, status) on public.students to authenticated;

-- -----------------------------------------------------------------------------
-- classes và các bảng con
-- -----------------------------------------------------------------------------
create policy classes_select on public.classes for select to authenticated
  using (app.is_workspace_owner(workspace_id) or (deleted_at is null and app.is_active_member_of_class(id)));
create policy classes_insert on public.classes for insert to authenticated
  with check (app.is_workspace_owner(workspace_id));
create policy classes_update on public.classes for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.classes to authenticated;
grant insert (workspace_id, name, description, capacity, join_mode) on public.classes to authenticated;
grant update (name, description, capacity, join_mode, status, deleted_at) on public.classes to authenticated;

-- class_members: học sinh chỉ thấy dòng của mình (SEC-03: không thấy học sinh khác trong lớp)
create policy members_select on public.class_members for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.is_my_student(student_id));
create policy members_insert on public.class_members for insert to authenticated
  with check (app.is_workspace_owner(workspace_id) and source in ('teacher', 'excel'));
create policy members_update on public.class_members for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.class_members to authenticated;
grant insert (workspace_id, class_id, student_id, status, source) on public.class_members to authenticated;
grant update (status) on public.class_members to authenticated;

-- invite_codes, join_requests: chỉ đọc. Ghi qua create_invite_code / revoke_invite_code / redeem_invite_code / decide_join_request
create policy invite_codes_select on public.invite_codes for select to authenticated
  using (app.is_workspace_owner(workspace_id));
grant select on public.invite_codes to authenticated;

create policy join_requests_select on public.join_requests for select to authenticated
  using (app.is_workspace_owner(workspace_id) or user_id = auth.uid());
grant select on public.join_requests to authenticated;

-- invite_attempts: không policy, không quyền => chỉ hàm nghiệp vụ truy cập được

create policy sessions_select on public.class_sessions for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.is_active_member_of_class(class_id));
create policy sessions_insert on public.class_sessions for insert to authenticated
  with check (app.is_workspace_owner(workspace_id));
create policy sessions_update on public.class_sessions for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.class_sessions to authenticated;
grant insert (workspace_id, class_id, title, starts_at, ends_at, status) on public.class_sessions to authenticated;
grant update (title, starts_at, ends_at, status) on public.class_sessions to authenticated;

create policy attendance_select on public.attendance for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.is_my_student(student_id));
create policy attendance_insert on public.attendance for insert to authenticated
  with check (app.is_workspace_owner(workspace_id));
create policy attendance_update on public.attendance for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.attendance to authenticated;
grant insert (workspace_id, session_id, student_id, status, note) on public.attendance to authenticated;
grant update (status, note) on public.attendance to authenticated;

create policy class_courses_select on public.class_courses for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.is_active_member_of_class(class_id));
create policy class_courses_insert on public.class_courses for insert to authenticated
  with check (app.is_workspace_owner(workspace_id));
create policy class_courses_update on public.class_courses for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.class_courses to authenticated;
grant insert (workspace_id, class_id, course_id) on public.class_courses to authenticated;
grant update (status) on public.class_courses to authenticated;

-- -----------------------------------------------------------------------------
-- Khóa học: chủ đọc hết; người khác chỉ đọc khóa đang bán công khai hoặc khóa mình có quyền
-- -----------------------------------------------------------------------------
create policy courses_select on public.courses for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.course_readable(id));
create policy courses_insert on public.courses for insert to authenticated
  with check (app.is_workspace_owner(workspace_id));
create policy courses_update on public.courses for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.courses to authenticated;
grant insert (workspace_id, title, description, cover_url, status) on public.courses to authenticated;
grant update (title, description, cover_url, status, deleted_at) on public.courses to authenticated;

create policy sections_select on public.course_sections for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.course_readable(course_id));
create policy sections_insert on public.course_sections for insert to authenticated
  with check (app.is_workspace_owner(workspace_id));
create policy sections_update on public.course_sections for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.course_sections to authenticated;
grant insert (workspace_id, course_id, title, position) on public.course_sections to authenticated;
grant update (title, position) on public.course_sections to authenticated;

-- Học sinh thấy tiêu đề bài (chương trình khóa) khi khóa đang bán hoặc đã có quyền; chỉ bài published, chưa xóa
create policy lessons_select on public.lessons for select to authenticated
  using (app.is_workspace_owner(workspace_id)
         or (status = 'published' and deleted_at is null and app.course_readable(course_id)));
create policy lessons_insert on public.lessons for insert to authenticated
  with check (app.is_workspace_owner(workspace_id));
create policy lessons_update on public.lessons for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.lessons to authenticated;
grant insert (workspace_id, course_id, section_id, title, position, status) on public.lessons to authenticated;
grant update (title, position, status, deleted_at) on public.lessons to authenticated;

-- lesson_assets: học sinh KHÔNG đọc trực tiếp (storage_key là bí mật). Dùng get_lesson_assets() / can_view_lesson().
create policy assets_select on public.lesson_assets for select to authenticated
  using (app.is_workspace_owner(workspace_id));
create policy assets_insert on public.lesson_assets for insert to authenticated
  with check (app.is_workspace_owner(workspace_id));
create policy assets_update on public.lesson_assets for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.lesson_assets to authenticated;
grant insert (workspace_id, lesson_id, kind, storage_key, duration_sec, size_bytes) on public.lesson_assets to authenticated;
grant update (retired_at) on public.lesson_assets to authenticated;
-- status / provider_asset_id do pipeline video (service_role) cập nhật

-- -----------------------------------------------------------------------------
-- Gói bán: giáo viên sửa; người khác chỉ thấy gói đang mở bán hoặc gói mình đã đặt
-- -----------------------------------------------------------------------------
create policy offerings_select on public.course_offerings for select to authenticated
  using (app.is_workspace_owner(workspace_id)
         or app.offering_is_open(id) or app.has_order_for_offering(id));
create policy offerings_insert on public.course_offerings for insert to authenticated
  with check (app.is_workspace_owner(workspace_id));
create policy offerings_update on public.course_offerings for update to authenticated
  using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));
grant select on public.course_offerings to authenticated;
grant insert (workspace_id, course_id, class_id, kind, title, price_vnd, access_days, status, sale_starts_at, sale_ends_at)
  on public.course_offerings to authenticated;
grant update (title, price_vnd, access_days, status, sale_starts_at, sale_ends_at)
  on public.course_offerings to authenticated;

-- -----------------------------------------------------------------------------
-- Chỉ đọc: tiền, quyền học, tiến độ, nhật ký (SEC-04, SEC-06)
-- -----------------------------------------------------------------------------
create policy orders_select on public.orders for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.is_my_student(student_id));
grant select on public.orders to authenticated;

create policy payments_select on public.payments for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.owns_order(order_id));
grant select on public.payments to authenticated;

create policy refunds_select on public.refunds for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.owns_order(order_id));
grant select on public.refunds to authenticated;

create policy grants_select on public.course_access_grants for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.is_my_student(student_id));
grant select on public.course_access_grants to authenticated;

create policy progress_select on public.lesson_progress for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.is_my_student(student_id));
grant select on public.lesson_progress to authenticated;

create policy segments_select on public.video_watch_segments for select to authenticated
  using (app.is_workspace_owner(workspace_id) or app.is_my_student(student_id));
grant select on public.video_watch_segments to authenticated;

create policy audit_select on public.audit_logs for select to authenticated
  using (app.is_workspace_owner(workspace_id));
grant select on public.audit_logs to authenticated;
