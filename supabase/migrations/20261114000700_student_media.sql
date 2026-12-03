-- Vai trò dành riêng cho tiến trình ký học liệu. Không cấp quyền đọc bảng ứng dụng.
do $$
begin
  if not exists (select from pg_roles where rolname = 'classhub_media_signer') then
    create role classhub_media_signer nologin noinherit;
  end if;
  -- Một số bản Supabase bảo vệ vai trò dịch vụ khỏi thay đổi bằng tài khoản chạy migration.
  -- Các quyền này chỉ cần khi bật ký học liệu học sinh.
  begin
    if exists (select from pg_roles where rolname = 'authenticator') then
      grant classhub_media_signer to authenticator;
    end if;
  exception when insufficient_privilege then
    raise warning 'Chưa thể gán classhub_media_signer cho authenticator. Quản trị viên cần cấu hình quyền ký học liệu riêng.';
  end;
  begin
    if exists (select from pg_roles where rolname = 'supabase_storage_admin') then
      grant classhub_media_signer to supabase_storage_admin;
    end if;
  exception when insufficient_privilege then
    raise warning 'Chưa thể gán classhub_media_signer cho supabase_storage_admin. Quản trị viên cần cấu hình quyền ký học liệu riêng.';
  end;
end $$;

grant usage on schema public, storage to classhub_media_signer;
grant select on storage.objects, storage.buckets to classhub_media_signer;

create function public.get_signable_lesson_key(p_lesson_id uuid, p_asset_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select a.storage_key from public.lesson_assets a
  join public.lessons l on l.id = a.lesson_id and l.workspace_id = a.workspace_id
  join public.courses c on c.id = l.course_id and c.workspace_id = l.workspace_id
  where a.id = p_asset_id and a.lesson_id = p_lesson_id and a.status = 'ready' and a.retired_at is null
    and l.status = 'published' and l.deleted_at is null and c.deleted_at is null
    and a.storage_key ~ ('^' || a.workspace_id::text || '/' || a.lesson_id::text || '/[a-f0-9-]{36}$')
$$;
revoke all on function public.get_signable_lesson_key(uuid, uuid) from public, anon, authenticated;
grant execute on function public.get_signable_lesson_key(uuid, uuid) to classhub_media_signer;

create policy classhub_student_media_signer on storage.objects for select to classhub_media_signer
using (bucket_id = 'lesson-media');
