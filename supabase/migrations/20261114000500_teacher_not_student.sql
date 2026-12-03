-- =============================================================================
-- ClassHub — Migration 5: tài khoản giáo viên không đóng vai học sinh (PRD D-07)
--
-- Quyết định: tài khoản loại `teacher` KHÔNG mua khóa, không nhập mã lớp, không có hồ sơ học sinh,
-- ở bất kỳ workspace nào (kể cả của chính mình).
--
-- Chặn ở hai tầng:
--  1. Hàm nghiệp vụ trả lỗi sớm, rõ nghĩa: create_order (raise), redeem_invite_code (jsonb).
--  2. Trigger ở các bảng nơi "tư cách học sinh" thực sự được ghi: students.user_id,
--     join_requests.user_id, orders.buyer_user_id. Áp dụng cho mọi đường vào, kể cả
--     decide_join_request và service_role.
--
-- Dữ liệu cũ: trigger chỉ chạy khi INSERT hoặc đổi user_id nên không làm hỏng dòng đã có.
-- Nếu đã có hồ sơ học sinh gắn với tài khoản giáo viên, cần gỡ liên kết thủ công:
--   select s.* from public.students s join public.users u on u.id = s.user_id where u.account_type = 'teacher';
-- =============================================================================

create or replace function app.require_student_account() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := nullif(to_jsonb(new) ->> tg_argv[0], '')::uuid;
begin
  if v_user is not null
     and not exists (select 1 from public.users u where u.id = v_user and u.account_type = 'student') then
    raise exception 'TEACHER_CANNOT_BE_STUDENT' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger students_require_student_account before insert or update of user_id on public.students
  for each row execute function app.require_student_account('user_id');
create trigger join_requests_require_student_account before insert on public.join_requests
  for each row execute function app.require_student_account('user_id');
create trigger orders_require_student_account before insert on public.orders
  for each row execute function app.require_student_account('buyer_user_id');

-- Thay thế hai hàm (giữ nguyên chữ ký nên quyền EXECUTE đã cấp được giữ lại), chỉ thêm kiểm tra ở đầu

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

  -- D-07: tài khoản giáo viên không đóng vai học sinh
  if app.is_teacher() then
    return jsonb_build_object('ok', false, 'error', 'TEACHER_CANNOT_BE_STUDENT');
  end if;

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

  -- D-07: tài khoản giáo viên không đóng vai học sinh (kể cả với khóa của chính mình)
  if app.is_teacher() then
    raise exception 'TEACHER_CANNOT_BE_STUDENT' using errcode = 'P0001';
  end if;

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
