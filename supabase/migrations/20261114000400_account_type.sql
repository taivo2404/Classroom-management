-- =============================================================================
-- ClassHub — Migration 4: vai trò tài khoản (PRD D-06)
--
-- Quyết định: vai trò (giáo viên / học sinh) được thiết lập NGAY KHI TẠO TÀI KHOẢN và
-- chỉ giáo viên mới tạo được workspace.
--
-- Cách làm
--  1. Giao diện đăng ký gửi `options.data = { account_type: 'teacher' | 'student' }`
--     (lưu vào auth.users.raw_user_meta_data). Trigger chép sang public.users.account_type
--     MỘT LẦN lúc INSERT. Giá trị khác 'teacher' (kể cả 'admin', sai chính tả, thiếu) => 'student'.
--  2. Sau đó cột không có quyền UPDATE với authenticated, và việc sửa metadata về sau
--     (auth.updateUser) không ảnh hưởng vì trigger chỉ chạy lúc INSERT.
--  3. Chặn ở hai tầng: policy RLS (báo lỗi sớm cho client) và trigger (chặn cả service_role).
--
-- Lưu ý: metadata lúc đăng ký do người dùng gửi, nên đây là lựa chọn TỰ CHỌN vai trò, không phải
-- giáo viên được duyệt. Muốn duyệt giáo viên, đổi nguồn sang app_metadata (chỉ server ghi được).
-- =============================================================================

alter table public.users
  add column account_type text not null default 'student'
  check (account_type in ('teacher', 'student'));

-- Dữ liệu đã có: ai đang sở hữu workspace thì là giáo viên
update public.users u
   set account_type = 'teacher'
 where exists (select 1 from public.workspaces w where w.owner_user_id = u.id);

create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.users (id, email, full_name, phone, account_type)
  values (new.id, new.email, nullif(new.raw_user_meta_data ->> 'full_name', ''), new.phone,
          case when new.raw_user_meta_data ->> 'account_type' = 'teacher' then 'teacher' else 'student' end)
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function app.is_teacher() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users u where u.id = auth.uid() and u.account_type = 'teacher')
$$;
grant execute on function app.is_teacher() to authenticated;

-- Tầng 1: RLS
drop policy ws_insert on public.workspaces;
create policy ws_insert on public.workspaces for insert to authenticated
  with check (owner_user_id = auth.uid() and app.is_teacher());

-- Tầng 2: trigger, áp dụng cả cho service_role và mọi đường khác
create or replace function app.workspaces_owner_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.users u
                  where u.id = new.owner_user_id and u.account_type = 'teacher') then
    raise exception 'OWNER_MUST_BE_TEACHER' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger workspaces_owner_guard before insert or update of owner_user_id on public.workspaces
  for each row execute function app.workspaces_owner_guard();

-- account_type KHÔNG nằm trong danh sách cột được UPDATE (migration 2 chỉ cấp full_name, phone)
