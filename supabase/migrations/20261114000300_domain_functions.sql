-- =============================================================================
-- ClassHub — Migration 3/3: logic nghiệp vụ trong DB (PRD mục 7, 9, 10)
--
-- Vì sao đặt trong DB: các quy tắc cần tính nguyên tử và không thể bị bỏ qua
-- (BR-01 một nơi duy nhất ghi quyền, BR-03 xác nhận đơn là một transaction,
-- BR-12 nhật ký bắt buộc). Next.js chỉ gọi RPC; `/lib/access` là lớp bọc mỏng.
--
-- Quy ước lỗi: RAISE EXCEPTION '<MÃ_LỖI>' USING errcode = 'P0001'. Client đọc `message`.
--   FORBIDDEN, UNAUTHENTICATED, INVALID_STATE, REASON_REQUIRED, CLASS_FULL, CLASS_ARCHIVED,
--   COURSE_NOT_AVAILABLE, ALREADY_ENROLLED, ORDER_NOT_PAYABLE, REFUND_EXCEEDS_PAID,
--   COURSE_HAS_ENROLLMENTS, LESSON_ASSET_NOT_READY, LESSON_HAS_NO_ASSET, WORKSPACE_MISMATCH ...
-- redeem_invite_code trả jsonb {ok:false,error:...} thay vì raise, để việc ghi lần thử sai
-- (BR-09) không bị rollback.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tiện ích nội bộ
-- -----------------------------------------------------------------------------
-- Chuỗi ngẫu nhiên Crockford base32 (bỏ I L O U), tối đa 8 ký tự. Dùng byte của UUID v4 (CSPRNG),
-- bỏ byte 6 và 8 vì chứa bit phiên bản/biến thể nên không đều.
create or replace function app.random_code(p_len int) returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_idx constant int[] := array[0, 1, 2, 3, 4, 5, 7, 9];
  v_bytes bytea := uuid_send(gen_random_uuid());
  v_out text := '';
  i int;
begin
  if p_len < 1 or p_len > 8 then raise exception 'INVALID_LENGTH' using errcode = 'P0001'; end if;
  for i in 1 .. p_len loop
    v_out := v_out || substr(v_alphabet, (get_byte(v_bytes, v_idx[i]) & 31) + 1, 1);
  end loop;
  return v_out;
end $$;

-- BR-12: ghi nhật ký. Chạy với quyền chủ sở hữu hàm nên không cần INSERT trực tiếp cho authenticated.
create or replace function app.write_audit(
  p_workspace uuid, p_role text, p_action text, p_entity_type text,
  p_entity_id uuid, p_reason text default null, p_diff jsonb default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.audit_logs (workspace_id, actor_user_id, actor_role, action, entity_type, entity_id, reason, diff)
  values (p_workspace, auth.uid(), p_role, p_action, p_entity_type, p_entity_id, p_reason, p_diff)
  returning id into v_id;
  return v_id;
end $$;

-- SEC-06: nhật ký chỉ thêm. Chặn cả UPDATE/DELETE/TRUNCATE (kể cả chủ bảng thường).
create or replace function app.audit_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'AUDIT_LOG_IMMUTABLE' using errcode = 'P0001';
end $$;
create trigger audit_logs_no_change   before update or delete on public.audit_logs
  for each row execute function app.audit_immutable();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function app.audit_immutable();

-- Tạo public.users khi có tài khoản auth mới (mẫu chuẩn của Supabase)
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.users (id, email, full_name, phone)
  values (new.id, new.email, nullif(new.raw_user_meta_data ->> 'full_name', ''), new.phone)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- -----------------------------------------------------------------------------
-- BR-01: cấp / thu hồi quyền ở MỘT nơi
-- -----------------------------------------------------------------------------
create or replace function app.grant_access(
  p_workspace uuid, p_student uuid, p_course uuid, p_source text,
  p_order uuid, p_class uuid, p_expires timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.course_access_grants
    (workspace_id, student_id, course_id, source, order_id, class_id, expires_at)
  values (p_workspace, p_student, p_course, p_source, p_order, p_class, p_expires)
  on conflict (student_id, course_id, source, ref_id) do update
    set status        = 'active',
        revoked_at    = null,
        revoke_reason = null,
        expires_at    = excluded.expires_at,
        granted_at    = case when public.course_access_grants.status = 'revoked' then now()
                             else public.course_access_grants.granted_at end
    where public.course_access_grants.status = 'revoked'
       or public.course_access_grants.source = 'manual';
end $$;

create or replace function app.revoke_grants(
  p_student uuid, p_source text, p_order uuid, p_class uuid, p_course uuid, p_reason text
) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  update public.course_access_grants g
     set status = 'revoked', revoked_at = now(), revoke_reason = p_reason
   where g.status = 'active'
     and g.source = p_source
     and (p_student is null or g.student_id = p_student)
     and (p_order   is null or g.order_id   = p_order)
     and (p_class   is null or g.class_id   = p_class)
     and (p_course  is null or g.course_id  = p_course);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- -----------------------------------------------------------------------------
-- class_members: sĩ số (BR-03.4, BR-05), lưu trữ lớp (AP-07), đồng bộ quyền theo lớp (AP-05)
-- -----------------------------------------------------------------------------
create or replace function app.class_members_before() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_class  public.classes%rowtype;
  v_active int;
begin
  if new.status = 'removed' and (tg_op = 'INSERT' or old.status <> 'removed') then
    new.removed_at := now();
  elsif new.status <> 'removed' then
    new.removed_at := null;
  end if;

  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    -- khóa dòng lớp để hai lần vào lớp đồng thời không cùng vượt sĩ số
    select * into v_class from public.classes where id = new.class_id for no key update;
    if v_class.status <> 'active' or v_class.deleted_at is not null then
      raise exception 'CLASS_ARCHIVED' using errcode = 'P0001';
    end if;
    if v_class.capacity is not null then
      select count(*) into v_active from public.class_members
       where class_id = new.class_id and status = 'active' and id <> new.id;
      if v_active >= v_class.capacity then
        raise exception 'CLASS_FULL' using errcode = 'P0001';
      end if;
    end if;
    if tg_op = 'UPDATE' then new.joined_at := now(); end if;
  end if;
  return new;
end $$;
create trigger class_members_before before insert or update of status on public.class_members
  for each row execute function app.class_members_before();

create or replace function app.class_members_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    for r in select course_id from public.class_courses
              where class_id = new.class_id and status = 'active' loop
      perform app.grant_access(new.workspace_id, new.student_id, r.course_id, 'class', null, new.class_id, null);
    end loop;
  elsif tg_op = 'UPDATE' and old.status = 'active' and new.status <> 'active' then
    perform app.revoke_grants(new.student_id, 'class', null, new.class_id, null, 'left_class');
  end if;
  return null;
end $$;
create trigger class_members_after after insert or update of status on public.class_members
  for each row execute function app.class_members_after();

-- AP-08: gắn / gỡ khóa khỏi lớp
create or replace function app.class_courses_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    for r in select student_id from public.class_members
              where class_id = new.class_id and status = 'active' loop
      perform app.grant_access(new.workspace_id, r.student_id, new.course_id, 'class', null, new.class_id, null);
    end loop;
  elsif tg_op = 'UPDATE' and old.status = 'active' and new.status = 'removed' then
    perform app.revoke_grants(null, 'class', null, new.class_id, new.course_id, 'course_unassigned');
  end if;
  return null;
end $$;
create trigger class_courses_after after insert or update of status on public.class_courses
  for each row execute function app.class_courses_after();

-- AP-07: lưu trữ lớp
create or replace function app.classes_before_update() returns trigger
language plpgsql as $$
begin
  if new.status = 'archived' and old.status <> 'archived' then new.archived_at := now();
  elsif new.status = 'active' and old.status = 'archived' then new.archived_at := null;
  end if;
  return new;
end $$;
create trigger classes_before_update before update of status on public.classes
  for each row execute function app.classes_before_update();

create or replace function app.classes_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'archived' and old.status <> 'archived' then
    update public.course_offerings set status = 'closed'
     where class_id = new.id and status <> 'closed';
  end if;
  return null;
end $$;
create trigger classes_after_update after update of status on public.classes
  for each row execute function app.classes_after_update();

create or replace function app.class_sessions_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.classes
                  where id = new.class_id and status = 'active' and deleted_at is null) then
    raise exception 'CLASS_ARCHIVED' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger class_sessions_before_insert before insert on public.class_sessions
  for each row execute function app.class_sessions_before_insert();

-- -----------------------------------------------------------------------------
-- Điểm danh: người ghi và thời điểm do server quyết định
-- -----------------------------------------------------------------------------
create or replace function app.attendance_before() returns trigger
language plpgsql as $$
begin
  new.marked_by := auth.uid();
  new.marked_at := now();
  return new;
end $$;
create trigger attendance_before before insert or update on public.attendance
  for each row execute function app.attendance_before();

-- -----------------------------------------------------------------------------
-- Khóa học: created_by do server gán; xóa mềm chỉ khi chưa từng có đơn/quyền (AP-04)
-- -----------------------------------------------------------------------------
create or replace function app.courses_before_insert() returns trigger
language plpgsql as $$
begin
  new.created_by := auth.uid();
  return new;
end $$;
create trigger courses_before_insert before insert on public.courses
  for each row execute function app.courses_before_insert();

create or replace function app.courses_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    if exists (select 1 from public.course_access_grants where course_id = new.id)
       or exists (select 1 from public.orders o
                    join public.course_offerings f on f.id = o.offering_id
                   where f.course_id = new.id) then
      raise exception 'COURSE_HAS_ENROLLMENTS' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger courses_before_update before update of deleted_at on public.courses
  for each row execute function app.courses_before_update();

-- Đổi giá gói phải ghi nhật ký (BR-12); đơn cũ giữ giá chụp (BR-07)
create or replace function app.offerings_after_price() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.price_vnd <> old.price_vnd then
    perform app.write_audit(new.workspace_id, 'teacher', 'offering.price_change', 'course_offerings', new.id,
      null, jsonb_build_object('old_price_vnd', old.price_vnd, 'new_price_vnd', new.price_vnd));
  end if;
  return null;
end $$;
create trigger offerings_after_price after update of price_vnd on public.course_offerings
  for each row execute function app.offerings_after_price();

-- -----------------------------------------------------------------------------
-- Bài học: điều kiện xuất bản (EX-13) và nhật ký ẩn/xóa (BR-12, EX-10)
-- Quy tắc: không có asset đang tải/xử lý/lỗi chưa bỏ qua, và có ít nhất một asset `ready`.
-- -----------------------------------------------------------------------------
create or replace function app.lessons_publish_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if exists (select 1 from public.lesson_assets a
                where a.lesson_id = new.id and a.retired_at is null
                  and a.status in ('uploading', 'processing', 'failed')) then
      raise exception 'LESSON_ASSET_NOT_READY' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.lesson_assets a
                    where a.lesson_id = new.id and a.retired_at is null and a.status = 'ready') then
      raise exception 'LESSON_HAS_NO_ASSET' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger lessons_publish_guard before insert or update of status on public.lessons
  for each row execute function app.lessons_publish_guard();

create or replace function app.lessons_after_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_affected int;
begin
  if new.status = 'hidden' and old.status <> 'hidden' then
    perform app.write_audit(new.workspace_id, 'teacher', 'lesson.hide', 'lessons', new.id);
  end if;
  if new.deleted_at is not null and old.deleted_at is null then
    select count(*) into v_affected from public.lesson_progress where lesson_id = new.id;
    perform app.write_audit(new.workspace_id, 'teacher', 'lesson.delete', 'lessons', new.id, null,
      jsonb_build_object('students_with_progress', v_affected));
  end if;
  return null;
end $$;
create trigger lessons_after_change after update of status, deleted_at on public.lessons
  for each row execute function app.lessons_after_change();

-- -----------------------------------------------------------------------------
-- Máy trạng thái đơn hàng (PRD 9.1): chặn mọi bước chuyển không hợp lệ, kể cả từ service_role
-- -----------------------------------------------------------------------------
create or replace function app.orders_guard() returns trigger
language plpgsql as $$
begin
  if new.status = old.status then return new; end if;
  if (old.status, new.status) in (
      ('pending_payment',      'awaiting_verification'),
      ('pending_payment',      'needs_review'),
      ('pending_payment',      'cancelled'),
      ('awaiting_verification','confirmed'),
      ('awaiting_verification','rejected'),
      ('needs_review',         'confirmed'),
      ('needs_review',         'rejected'),
      ('confirmed',            'partially_refunded'),
      ('confirmed',            'refunded'),
      ('partially_refunded',   'refunded')) then
    return new;
  end if;
  raise exception 'INVALID_STATE' using errcode = 'P0001';
end $$;
create trigger orders_guard before update of status on public.orders
  for each row execute function app.orders_guard();

-- -----------------------------------------------------------------------------
-- Hồ sơ học sinh gắn với tài khoản
-- -----------------------------------------------------------------------------
create or replace function app.ensure_student(p_workspace uuid, p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_name text; v_email text; v_phone text;
begin
  select id into v_id from public.students where workspace_id = p_workspace and user_id = p_user;
  if v_id is not null then return v_id; end if;

  select pu.full_name, au.email, pu.phone into v_name, v_email, v_phone
    from public.users pu left join auth.users au on au.id = pu.id
   where pu.id = p_user;

  insert into public.students (workspace_id, user_id, full_name, email, phone)
  values (p_workspace, p_user,
          coalesce(nullif(btrim(v_name), ''), nullif(split_part(coalesce(v_email, ''), '@', 1), ''), 'Học sinh'),
          v_email, v_phone)
  on conflict (workspace_id, user_id) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.students where workspace_id = p_workspace and user_id = p_user;
  end if;
  return v_id;
end $$;

-- =============================================================================
-- RPC: MÃ MỜI VÀ THAM GIA LỚP (D-03, BR-09, EX-15)
-- =============================================================================
create or replace function public.create_invite_code(
  p_class_id uuid, p_max_uses int default null, p_expires_at timestamptz default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_class public.classes%rowtype;
  v_code text;
  v_tries int := 0;
begin
  select * into v_class from public.classes where id = p_class_id;
  if not found or not app.is_workspace_owner(v_class.workspace_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_class.status <> 'active' or v_class.deleted_at is not null then
    raise exception 'CLASS_ARCHIVED' using errcode = 'P0001';
  end if;

  loop
    v_code := app.random_code(8);
    begin
      insert into public.invite_codes (workspace_id, class_id, code, max_uses, expires_at, created_by)
      values (v_class.workspace_id, p_class_id, v_code, p_max_uses, p_expires_at, auth.uid());
      return v_code;
    exception when unique_violation then
      v_tries := v_tries + 1;
      if v_tries > 5 then raise; end if;
    end;
  end loop;
end $$;

create or replace function public.revoke_invite_code(p_code_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_code public.invite_codes%rowtype;
begin
  select * into v_code from public.invite_codes where id = p_code_id for update;
  if not found or not app.is_workspace_owner(v_code.workspace_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_code.status = 'revoked' then return; end if;
  update public.invite_codes set status = 'revoked', revoked_at = now() where id = p_code_id;
  perform app.write_audit(v_code.workspace_id, 'teacher', 'invite_code.revoke', 'invite_codes', p_code_id, p_reason);
end $$;

create or replace function public.redeem_invite_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid       uuid := auth.uid();
  v_email     text;
  v_verified  boolean;
  v_phone     text;
  v_name      text;
  v_code      public.invite_codes%rowtype;
  v_class     public.classes%rowtype;
  v_student   uuid;
  v_member    public.class_members%rowtype;
  v_has_member boolean := false;
  v_cands     uuid[];
  v_matched   uuid;
  v_basis     text := 'none';
  v_ambiguous boolean := false;
  v_force_pending boolean := false;
  v_active    int;
  v_req       uuid;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = 'P0001'; end if;

  select au.email, au.email_confirmed_at is not null, pu.phone, pu.full_name
    into v_email, v_verified, v_phone, v_name
    from auth.users au join public.users pu on pu.id = au.id
   where au.id = v_uid;
  if not found then raise exception 'UNAUTHENTICATED' using errcode = 'P0001'; end if;

  -- BR-09: tối đa 7 lần thử sai trong 15 phút
  if (select count(*) from public.invite_attempts
       where user_id = v_uid and attempted_at > now() - interval '15 minutes') >= 7 then
    return jsonb_build_object('ok', false, 'error', 'TOO_MANY_ATTEMPTS');
  end if;

  select * into v_code from public.invite_codes where code = upper(btrim(p_code)) for update;
  if found then
    select * into v_class from public.classes where id = v_code.class_id;
  end if;
  if not found
     or v_code.status <> 'active'
     or (v_code.expires_at is not null and v_code.expires_at <= now())
     or (v_code.max_uses is not null and v_code.used_count >= v_code.max_uses)
     or v_class.status <> 'active' or v_class.deleted_at is not null then
    insert into public.invite_attempts (user_id) values (v_uid);
    return jsonb_build_object('ok', false, 'error', 'INVALID_CODE');
  end if;

  -- Hồ sơ hiện có của tài khoản trong workspace này?
  select id into v_student from public.students
   where workspace_id = v_class.workspace_id and user_id = v_uid;

  if v_student is null then
    -- Tìm hồ sơ chưa liên kết khớp email ĐÃ XÁC MINH
    if v_verified and v_email is not null then
      select array_agg(id) into v_cands from public.students
       where workspace_id = v_class.workspace_id and user_id is null
         and lower(email) = lower(v_email);
      if cardinality(v_cands) = 1 then v_matched := v_cands[1]; v_basis := 'email';
      elsif cardinality(v_cands) > 1 then v_ambiguous := true;
      end if;
    end if;
    -- Chỉ khớp SĐT (chưa xác minh) => luôn chờ giáo viên duyệt
    if v_matched is null and not v_ambiguous and nullif(regexp_replace(coalesce(v_phone, ''), '\D', '', 'g'), '') is not null then
      select array_agg(id) into v_cands from public.students
       where workspace_id = v_class.workspace_id and user_id is null
         and regexp_replace(coalesce(phone, ''), '\D', '', 'g') = regexp_replace(v_phone, '\D', '', 'g');
      if cardinality(v_cands) = 1 then v_matched := v_cands[1]; v_basis := 'phone'; v_force_pending := true;
      elsif cardinality(v_cands) > 1 then v_ambiguous := true;
      end if;
    end if;
    if v_ambiguous then v_force_pending := true; v_matched := null; v_basis := 'none'; end if;
  end if;

  -- Tình trạng thành viên của hồ sơ đã biết
  if coalesce(v_student, v_matched) is not null then
    select * into v_member from public.class_members
     where class_id = v_class.id and student_id = coalesce(v_student, v_matched);
    v_has_member := found;
    if v_has_member and v_member.status in ('active', 'paused') and v_student is not null then
      return jsonb_build_object('ok', false, 'error', 'ALREADY_MEMBER');
    end if;
    -- Từng bị xóa khỏi lớp: không tự quay lại, phải được giáo viên duyệt
    if v_has_member and v_member.status = 'removed' then v_force_pending := true; end if;
  end if;

  if v_class.join_mode = 'approval' or v_force_pending then
    insert into public.join_requests (workspace_id, class_id, invite_code_id, user_id, matched_student_id, match_basis)
    values (v_class.workspace_id, v_class.id, v_code.id, v_uid, coalesce(v_student, v_matched),
            case when v_student is not null then 'none' else v_basis end)
    on conflict (class_id, user_id) where status = 'pending' do nothing
    returning id into v_req;
    if v_req is not null then
      update public.invite_codes
         set used_count = used_count + 1,
             status = case when max_uses is not null and used_count + 1 >= max_uses then 'expired' else status end
       where id = v_code.id;
    end if;
    return jsonb_build_object('ok', true, 'result', 'pending', 'class_id', v_class.id);
  end if;

  -- Vào thẳng (lớp `auto`)
  if v_class.capacity is not null then
    select count(*) into v_active from public.class_members where class_id = v_class.id and status = 'active';
    if v_active >= v_class.capacity and not (v_has_member and v_member.status = 'active') then
      return jsonb_build_object('ok', false, 'error', 'CLASS_FULL');
    end if;
  end if;

  if v_student is null and v_matched is not null then
    update public.students set user_id = v_uid where id = v_matched and user_id is null;
    v_student := v_matched;
  elsif v_student is null then
    v_student := app.ensure_student(v_class.workspace_id, v_uid);
  end if;

  if not v_has_member then
    insert into public.class_members (workspace_id, class_id, student_id, status, source)
    values (v_class.workspace_id, v_class.id, v_student, 'active', 'code');
  end if;

  update public.invite_codes
     set used_count = used_count + 1,
         status = case when max_uses is not null and used_count + 1 >= max_uses then 'expired' else status end
   where id = v_code.id;

  return jsonb_build_object('ok', true, 'result', 'joined', 'class_id', v_class.id, 'student_id', v_student);
end $$;

create or replace function public.decide_join_request(
  p_request_id uuid, p_approve boolean, p_student_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_req     public.join_requests%rowtype;
  v_student public.students%rowtype;
  v_member  public.class_members%rowtype;
  v_sid     uuid;
begin
  select * into v_req from public.join_requests where id = p_request_id for update;
  if not found or not app.is_workspace_owner(v_req.workspace_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  if not p_approve then
    update public.join_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now()
     where id = p_request_id;
    perform app.write_audit(v_req.workspace_id, 'teacher', 'join_request.reject', 'join_requests', p_request_id);
    return jsonb_build_object('ok', true, 'result', 'rejected');
  end if;

  -- Chọn hồ sơ: giáo viên chỉ định > gợi ý khớp > hồ sơ đã liên kết > tạo mới
  v_sid := coalesce(p_student_id, v_req.matched_student_id);
  if v_sid is null then
    select id into v_sid from public.students
     where workspace_id = v_req.workspace_id and user_id = v_req.user_id;
  end if;
  if v_sid is null then
    v_sid := app.ensure_student(v_req.workspace_id, v_req.user_id);
  end if;

  select * into v_student from public.students where id = v_sid;
  if not found or v_student.workspace_id <> v_req.workspace_id then
    raise exception 'WORKSPACE_MISMATCH' using errcode = 'P0001';
  end if;
  if v_student.user_id is not null and v_student.user_id <> v_req.user_id then
    raise exception 'STUDENT_ALREADY_LINKED' using errcode = 'P0001';
  end if;
  if v_student.user_id is null then
    begin
      update public.students set user_id = v_req.user_id where id = v_sid;
    exception when unique_violation then
      raise exception 'USER_ALREADY_LINKED' using errcode = 'P0001';
    end;
  end if;

  select * into v_member from public.class_members where class_id = v_req.class_id and student_id = v_sid;
  if not found then
    insert into public.class_members (workspace_id, class_id, student_id, status, source)
    values (v_req.workspace_id, v_req.class_id, v_sid, 'active', 'code');
  elsif v_member.status <> 'active' then
    update public.class_members set status = 'active' where id = v_member.id;   -- trigger kiểm sĩ số
  end if;

  update public.join_requests set status = 'approved', decided_by = auth.uid(), decided_at = now(),
         matched_student_id = v_sid
   where id = p_request_id;
  perform app.write_audit(v_req.workspace_id, 'teacher', 'join_request.approve', 'join_requests', p_request_id,
    null, jsonb_build_object('student_id', v_sid));
  return jsonb_build_object('ok', true, 'result', 'approved', 'student_id', v_sid);
end $$;

-- =============================================================================
-- RPC: ĐƠN HÀNG (BR-03, BR-04, BR-05, BR-07; EX-01..EX-09, EX-12)
-- =============================================================================
create or replace function public.offering_seats_open(p_offering_id uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_off   public.course_offerings%rowtype;
  v_class public.classes%rowtype;
  v_active int;
begin
  if not app.offering_is_open(p_offering_id) then return false; end if;
  select * into v_off from public.course_offerings where id = p_offering_id;
  if v_off.class_id is null then return true; end if;
  select * into v_class from public.classes where id = v_off.class_id;
  if v_class.capacity is null then return true; end if;
  select count(*) into v_active from public.class_members where class_id = v_class.id and status = 'active';
  return v_active < v_class.capacity;
end $$;

create or replace function public.create_order(p_offering_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_off     public.course_offerings%rowtype;
  v_class   public.classes%rowtype;
  v_student uuid;
  v_order   uuid;
  v_active  int;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = 'P0001'; end if;

  select * into v_off from public.course_offerings where id = p_offering_id;
  if not found or not app.offering_is_open(p_offering_id) then
    raise exception 'COURSE_NOT_AVAILABLE' using errcode = 'P0001';              -- EX-09
  end if;

  v_student := app.ensure_student(v_off.workspace_id, v_uid);

  -- EX-01: đã có quyền hiệu lực từ chính gói này
  if exists (select 1 from public.course_access_grants g
               join public.orders o on o.id = g.order_id
              where g.student_id = v_student and o.offering_id = p_offering_id
                and g.status = 'active' and (g.expires_at is null or g.expires_at > now())) then
    raise exception 'ALREADY_ENROLLED' using errcode = 'P0001';
  end if;

  -- BR-04: đã có đơn mở cho gói này thì trả lại đơn đó
  select id into v_order from public.orders
   where student_id = v_student and offering_id = p_offering_id
     and status in ('pending_payment', 'awaiting_verification', 'needs_review');
  if v_order is not null then return v_order; end if;

  -- BR-05: gói theo lớp hết chỗ (người đã là thành viên active không chiếm thêm chỗ, EX-07)
  if v_off.class_id is not null then
    select * into v_class from public.classes where id = v_off.class_id;
    if v_class.capacity is not null
       and not exists (select 1 from public.class_members
                        where class_id = v_class.id and student_id = v_student and status = 'active') then
      select count(*) into v_active from public.class_members where class_id = v_class.id and status = 'active';
      if v_active >= v_class.capacity then
        raise exception 'CLASS_FULL' using errcode = 'P0001';                    -- EX-06a
      end if;
    end if;
  end if;

  insert into public.orders (workspace_id, offering_id, student_id, buyer_user_id, price_vnd,
                             transfer_code, expires_at)
  values (v_off.workspace_id, p_offering_id, v_student, v_uid, v_off.price_vnd,
          'CH' || app.random_code(8), now() + interval '72 hours')              -- giá được chụp lại (BR-07)
  returning id into v_order;
  return v_order;
end $$;

-- Học sinh báo đã chuyển, hoặc giáo viên ghi nhận khoản chuyển. Chỉ từ pending_payment (PRD 9.1).
create or replace function public.record_payment(
  p_order_id uuid, p_amount_vnd bigint, p_bank_ref text default null, p_proof_url text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_pay   uuid;
  v_ok    boolean;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not (app.is_workspace_owner(v_order.workspace_id) or app.owns_order(p_order_id)) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_order.status <> 'pending_payment' then
    raise exception 'ORDER_NOT_PAYABLE' using errcode = 'P0001';
  end if;

  v_ok := (p_amount_vnd = v_order.price_vnd);
  insert into public.payments (workspace_id, order_id, amount_vnd, bank_ref, proof_url, status, reported_by)
  values (v_order.workspace_id, p_order_id, p_amount_vnd, nullif(btrim(p_bank_ref), ''), p_proof_url,
          case when v_ok then 'matched' else 'mismatch' end, auth.uid())
  returning id into v_pay;

  update public.orders
     set status = case when v_ok then 'awaiting_verification' else 'needs_review' end
   where id = p_order_id;                                                         -- EX-03, EX-04
  return v_pay;
end $$;

-- BR-03: xác nhận đơn là MỘT transaction, idempotent
create or replace function public.confirm_order(p_order_id uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ws      uuid;
  v_order   public.orders%rowtype;
  v_off     public.course_offerings%rowtype;
  v_member  public.class_members%rowtype;
  v_expires timestamptz;
begin
  select workspace_id into v_ws from public.orders where id = p_order_id;
  if v_ws is null or not app.is_workspace_owner(v_ws) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;   -- (1) khóa dòng đơn

  if v_order.status = 'confirmed' then                                          -- (2) idempotent (EX-05)
    return jsonb_build_object('ok', true, 'already_confirmed', true, 'order_id', p_order_id);
  end if;
  if v_order.status not in ('awaiting_verification', 'needs_review') then       -- (3)
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_order.status = 'needs_review' and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';                  -- EX-04
  end if;

  select * into v_off from public.course_offerings where id = v_order.offering_id;

  if v_off.class_id is not null then                                            -- (4)(5) trigger kiểm sĩ số
    select * into v_member from public.class_members
     where class_id = v_off.class_id and student_id = v_order.student_id;
    if not found then
      insert into public.class_members (workspace_id, class_id, student_id, status, source)
      values (v_order.workspace_id, v_off.class_id, v_order.student_id, 'active', 'purchase');
    elsif v_member.status <> 'active' then
      update public.class_members set status = 'active' where id = v_member.id;
    end if;                                                                     -- đã active: giữ nguyên (EX-07)
  end if;

  v_expires := case when v_off.access_days is null then null
                    else now() + make_interval(days => v_off.access_days) end;  -- AP-02
  perform app.grant_access(v_order.workspace_id, v_order.student_id, v_off.course_id,
                           'purchase', p_order_id, null, v_expires);            -- (6)

  update public.orders set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid()
   where id = p_order_id;                                                       -- (7)
  update public.payments set verified_by = auth.uid(), verified_at = now()
   where order_id = p_order_id and status in ('matched', 'mismatch');

  perform app.write_audit(v_order.workspace_id, 'teacher', 'order.confirm', 'orders', p_order_id,
    p_note, jsonb_build_object('price_vnd', v_order.price_vnd, 'was', v_order.status));   -- (8)
  return jsonb_build_object('ok', true, 'already_confirmed', false, 'order_id', p_order_id);
end $$;

create or replace function public.reject_order(p_order_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not app.is_workspace_owner(v_order.workspace_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  if v_order.status not in ('awaiting_verification', 'needs_review') then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  update public.orders set status = 'rejected' where id = p_order_id;
  perform app.write_audit(v_order.workspace_id, 'teacher', 'order.reject', 'orders', p_order_id, p_reason);
end $$;

create or replace function public.cancel_order(p_order_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_owner boolean;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  v_owner := found and app.is_workspace_owner(v_order.workspace_id);
  if not found or not (v_owner or app.owns_order(p_order_id)) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_order.status <> 'pending_payment' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  update public.orders set status = 'cancelled' where id = p_order_id;
  perform app.write_audit(v_order.workspace_id, case when v_owner then 'teacher' else 'student' end,
                          'order.cancel', 'orders', p_order_id);
end $$;

-- Dành cho pg_cron / Edge Function (service_role): đơn chưa chuyển khoản quá hạn thì hủy
create or replace function public.expire_pending_orders() returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  update public.orders set status = 'cancelled'
   where status = 'pending_payment' and expires_at is not null and expires_at < now();
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- EX-12 / AP-06: ghi nhận hoàn tiền (tiền thật chuyển ngoài hệ thống)
create or replace function public.record_refund(
  p_order_id uuid, p_amount_vnd bigint, p_revoke_access boolean default false,
  p_reason text default null, p_remove_member boolean default true
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order    public.orders%rowtype;
  v_off      public.course_offerings%rowtype;
  v_paid     bigint;
  v_refunded bigint;
  v_pay      uuid;
  v_full     boolean;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not app.is_workspace_owner(v_order.workspace_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_order.status not in ('confirmed', 'partially_refunded') then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  select coalesce(sum(amount_vnd), 0) into v_paid from public.payments
   where order_id = p_order_id and verified_at is not null and status in ('matched', 'mismatch');
  select coalesce(sum(amount_vnd), 0) into v_refunded from public.refunds where order_id = p_order_id;
  if p_amount_vnd <= 0 or v_refunded + p_amount_vnd > v_paid then
    raise exception 'REFUND_EXCEEDS_PAID' using errcode = 'P0001';
  end if;

  select id into v_pay from public.payments
   where order_id = p_order_id and verified_at is not null and status in ('matched', 'mismatch')
   order by amount_vnd desc limit 1;

  v_full := (v_refunded + p_amount_vnd = v_paid);
  insert into public.refunds (workspace_id, order_id, payment_id, amount_vnd, revoke_access, reason, created_by)
  values (v_order.workspace_id, p_order_id, v_pay, p_amount_vnd, (p_revoke_access or v_full), p_reason, auth.uid());

  update public.orders set status = case when v_full then 'refunded' else 'partially_refunded' end
   where id = p_order_id;

  if v_full or p_revoke_access then
    perform app.revoke_grants(null, 'purchase', p_order_id, null, null, 'refund');
    -- Gói theo lớp: học sinh vào lớp nhờ đơn này (source = purchase) thì rời lớp, kéo theo quyền theo lớp
    select * into v_off from public.course_offerings where id = v_order.offering_id;
    if p_remove_member and v_off.class_id is not null then
      update public.class_members set status = 'removed'
       where class_id = v_off.class_id and student_id = v_order.student_id
         and source = 'purchase' and status <> 'removed';
    end if;
  end if;

  perform app.write_audit(v_order.workspace_id, 'teacher', 'order.refund', 'orders', p_order_id, p_reason,
    jsonb_build_object('amount_vnd', p_amount_vnd, 'full', v_full, 'revoked', (v_full or p_revoke_access)));
  return jsonb_build_object('ok', true, 'full', v_full, 'status',
    case when v_full then 'refunded' else 'partially_refunded' end);
end $$;

-- =============================================================================
-- RPC: QUYỀN THỦ CÔNG (AP-09)
-- =============================================================================
create or replace function public.grant_course_access_manual(
  p_student_id uuid, p_course_id uuid, p_reason text, p_expires_at timestamptz default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_student public.students%rowtype;
  v_course  public.courses%rowtype;
begin
  select * into v_student from public.students where id = p_student_id;
  if not found or not app.is_workspace_owner(v_student.workspace_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_course from public.courses where id = p_course_id and deleted_at is null;
  if not found or v_course.workspace_id <> v_student.workspace_id then
    raise exception 'WORKSPACE_MISMATCH' using errcode = 'P0001';
  end if;
  perform app.grant_access(v_student.workspace_id, p_student_id, p_course_id, 'manual', null, null, p_expires_at);
  perform app.write_audit(v_student.workspace_id, 'teacher', 'grant.manual', 'students', p_student_id, p_reason,
    jsonb_build_object('course_id', p_course_id, 'expires_at', p_expires_at));
end $$;

create or replace function public.revoke_course_access(p_grant_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_grant public.course_access_grants%rowtype;
begin
  select * into v_grant from public.course_access_grants where id = p_grant_id for update;
  if not found or not app.is_workspace_owner(v_grant.workspace_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  update public.course_access_grants
     set status = 'revoked', revoked_at = now(), revoke_reason = 'manual'
   where id = p_grant_id and status = 'active';
  perform app.write_audit(v_grant.workspace_id, 'teacher', 'grant.revoke', 'course_access_grants', p_grant_id, p_reason);
end $$;

-- BR-12: nhật ký xuất dữ liệu học sinh (việc xuất do ứng dụng thực hiện)
create or replace function public.log_student_export(p_workspace_id uuid, p_row_count int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_workspace_owner(p_workspace_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  perform app.write_audit(p_workspace_id, 'teacher', 'export.students', 'workspaces', p_workspace_id, null,
    jsonb_build_object('row_count', p_row_count));
end $$;

-- BR-08: cổng hỗ trợ của quản trị viên. Server phải gọi hàm này TRƯỚC khi dùng service_role đọc dữ liệu tenant.
create or replace function public.admin_open_support_session(p_workspace_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  return app.write_audit(p_workspace_id, 'admin', 'support.open', 'workspaces', p_workspace_id, p_reason);
end $$;

-- =============================================================================
-- RPC: XEM BÀI HỌC VÀ TIẾN ĐỘ (AP-01, AP-10, BR-10; AC-09, EX-14)
-- =============================================================================
-- Máy chủ Next.js gọi hàm này bằng JWT của người dùng TRƯỚC khi cấp signed URL (AP-10).
create or replace function public.can_view_lesson(p_lesson_id uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_lesson public.lessons%rowtype;
  v_course public.courses%rowtype;
begin
  if auth.uid() is null then return false; end if;
  select * into v_lesson from public.lessons where id = p_lesson_id and deleted_at is null;
  if not found then return false; end if;
  select * into v_course from public.courses where id = v_lesson.course_id and deleted_at is null;
  if not found then return false; end if;
  if app.is_workspace_owner(v_lesson.workspace_id) then return true; end if;   -- giáo viên xem trước
  return v_lesson.status = 'published' and app.has_course_access(v_lesson.course_id);
end $$;

-- Học sinh nhận metadata, KHÔNG nhận storage_key; máy chủ lấy khóa bằng service_role sau khi can_view_lesson = true
create or replace function public.get_lesson_assets(p_lesson_id uuid)
returns table (id uuid, kind text, duration_sec int, size_bytes bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_view_lesson(p_lesson_id) then return; end if;
  return query
    select a.id, a.kind, a.duration_sec, a.size_bytes
      from public.lesson_assets a
     where a.lesson_id = p_lesson_id and a.status = 'ready' and a.retired_at is null
     order by a.created_at;
end $$;

-- Tham số BR-10: độ dài tối đa một đoạn báo cáo và ngưỡng hoàn thành
create or replace function app.max_segment_sec() returns int language sql immutable as $$ select 900 $$;
create or replace function app.completion_threshold() returns numeric language sql immutable as $$ select 0.92::numeric $$;

create or replace function public.record_watch_segment(
  p_lesson_id uuid, p_asset_id uuid, p_start_sec int, p_end_sec int, p_device_id text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_lesson  public.lessons%rowtype;
  v_asset   public.lesson_assets%rowtype;
  v_student uuid;
  v_unique  int;
  v_total   int;
  v_status  text;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = 'P0001'; end if;
  if not public.can_view_lesson(p_lesson_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select * into v_lesson from public.lessons where id = p_lesson_id;

  select id into v_student from public.students where workspace_id = v_lesson.workspace_id and user_id = v_uid;
  if v_student is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_A_STUDENT');          -- giáo viên xem trước: không ghi tiến độ
  end if;

  select * into v_asset from public.lesson_assets
   where id = p_asset_id and lesson_id = p_lesson_id and kind = 'video' and status = 'ready' and retired_at is null;
  if not found
     or p_start_sec < 0 or p_start_sec >= p_end_sec
     or p_end_sec - p_start_sec > app.max_segment_sec()
     or (v_asset.duration_sec is not null and p_end_sec > v_asset.duration_sec) then
    raise exception 'INVALID_SEGMENT' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_student::text || ':' || p_lesson_id::text, 0));

  insert into public.video_watch_segments (workspace_id, student_id, lesson_id, asset_id, start_sec, end_sec, device_id)
  values (v_lesson.workspace_id, v_student, p_lesson_id, p_asset_id, p_start_sec, p_end_sec, p_device_id);

  -- Thời gian xem DUY NHẤT = tổng độ dài HỢP các đoạn, tính riêng từng video rồi cộng
  with segs as (
    select s.asset_id, s.start_sec as st, s.end_sec as en
      from public.video_watch_segments s
      join public.lesson_assets a on a.id = s.asset_id and a.status = 'ready' and a.retired_at is null
     where s.student_id = v_student and s.lesson_id = p_lesson_id
  ), ord as (
    select asset_id, st, en,
           max(en) over (partition by asset_id order by st, en
                         rows between unbounded preceding and 1 preceding) as prev_en
      from segs
  )
  select coalesce(sum(greatest(0, en - greatest(st, coalesce(prev_en, st)))), 0)::int into v_unique from ord;

  select coalesce(sum(duration_sec), 0)::int into v_total from public.lesson_assets
   where lesson_id = p_lesson_id and kind = 'video' and status = 'ready' and retired_at is null;

  v_status := case when v_total > 0 and v_unique >= app.completion_threshold() * v_total
                   then 'completed' else 'in_progress' end;

  insert into public.lesson_progress (workspace_id, student_id, lesson_id, status, watched_sec_unique,
                                      last_position_sec, completed_at)
  values (v_lesson.workspace_id, v_student, p_lesson_id, v_status, v_unique, p_end_sec,
          case when v_status = 'completed' then now() end)
  on conflict (student_id, lesson_id) do update
    set watched_sec_unique = excluded.watched_sec_unique,
        last_position_sec  = excluded.last_position_sec,
        status             = case when public.lesson_progress.status = 'completed' then 'completed'
                                  else excluded.status end,
        completed_at       = coalesce(public.lesson_progress.completed_at, excluded.completed_at);

  return jsonb_build_object('ok', true, 'watched_sec_unique', v_unique, 'status', v_status);
end $$;

-- =============================================================================
-- QUYỀN GỌI HÀM
-- Mặc định ở migration 2: không ai có EXECUTE. Cấp lại có chủ đích:
-- =============================================================================
do $$
declare f text;
begin
  foreach f in array array[
    'public.create_invite_code(uuid,int,timestamptz)',
    'public.revoke_invite_code(uuid,text)',
    'public.redeem_invite_code(text)',
    'public.decide_join_request(uuid,boolean,uuid)',
    'public.offering_seats_open(uuid)',
    'public.create_order(uuid)',
    'public.record_payment(uuid,bigint,text,text)',
    'public.confirm_order(uuid,text)',
    'public.reject_order(uuid,text)',
    'public.cancel_order(uuid)',
    'public.record_refund(uuid,bigint,boolean,text,boolean)',
    'public.grant_course_access_manual(uuid,uuid,text,timestamptz)',
    'public.revoke_course_access(uuid,text)',
    'public.log_student_export(uuid,int)',
    'public.admin_open_support_session(uuid,text)',
    'public.can_view_lesson(uuid)',
    'public.get_lesson_assets(uuid)',
    'public.record_watch_segment(uuid,uuid,int,int,text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke all on function public.expire_pending_orders() from public, anon, authenticated;
grant execute on function public.expire_pending_orders() to service_role;

-- Hàm nội bộ trong schema app: không ai ngoài chủ sở hữu (trigger/hàm definer vẫn chạy bình thường)
revoke all on function app.grant_access(uuid, uuid, uuid, text, uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function app.revoke_grants(uuid, text, uuid, uuid, uuid, text)            from public, anon, authenticated;
revoke all on function app.write_audit(uuid, text, text, text, uuid, text, jsonb)       from public, anon, authenticated;
revoke all on function app.ensure_student(uuid, uuid)                                   from public, anon, authenticated;
revoke all on function app.random_code(int)                                             from public, anon, authenticated;
