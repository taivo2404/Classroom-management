alter table public.courses add column category text, add column objectives text, add column audience text;
grant insert (category, objectives, audience) on public.courses to authenticated;
grant update (category, objectives, audience) on public.courses to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lesson-media', 'lesson-media', false, 52428800, array['video/mp4', 'video/webm', 'application/pdf']);

-- Khóa tệp gắn với chính bài học và workspace của chủ sở hữu.
create policy classhub_lesson_media_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'lesson-media' and exists (
    select 1 from public.lesson_assets a
    join public.lessons l on l.id = a.lesson_id and l.workspace_id = a.workspace_id
    join public.courses c on c.id = l.course_id and c.workspace_id = l.workspace_id
    where a.storage_key = name and a.status = 'uploading' and a.retired_at is null
      and l.deleted_at is null and c.deleted_at is null and l.status in ('draft', 'hidden')
      and name ~ ('^' || a.workspace_id::text || '/' || a.lesson_id::text || '/[a-f0-9-]{36}$')
      and app.is_workspace_owner(a.workspace_id)
  )
);

create policy classhub_lesson_media_select on storage.objects for select to authenticated
using (
  bucket_id = 'lesson-media' and exists (
    select 1 from public.lesson_assets a
    join public.lessons l on l.id = a.lesson_id and l.workspace_id = a.workspace_id
    join public.courses c on c.id = l.course_id and c.workspace_id = l.workspace_id
    where a.storage_key = name and a.status = 'ready' and a.retired_at is null
      and l.deleted_at is null and c.deleted_at is null and l.status <> 'hidden'
      and name ~ ('^' || a.workspace_id::text || '/' || a.lesson_id::text || '/[a-f0-9-]{36}$')
      and app.is_workspace_owner(a.workspace_id)
  )
);

create function public.finish_lesson_upload(p_asset_id uuid, p_uploaded boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_asset public.lesson_assets%rowtype;
  v_mime text;
  v_status text;
begin
  select a.* into v_asset from public.lesson_assets a
    join public.lessons l on l.id = a.lesson_id and l.workspace_id = a.workspace_id
    join public.courses c on c.id = l.course_id and c.workspace_id = l.workspace_id
    where a.id = p_asset_id and a.retired_at is null
      and l.deleted_at is null and c.deleted_at is null
      and app.is_workspace_owner(a.workspace_id)
      and a.storage_key ~ ('^' || a.workspace_id::text || '/' || a.lesson_id::text || '/[a-f0-9-]{36}$')
    for update of a;
  if not found then raise exception 'ASSET_NOT_FOUND' using errcode = 'P0001'; end if;

  if v_asset.status <> 'uploading' then return v_asset.status; end if;
  if p_uploaded then
    select o.metadata ->> 'mimetype' into v_mime from storage.objects o
      where o.bucket_id = 'lesson-media' and o.name = v_asset.storage_key;
  end if;
  v_status := case
    when v_asset.kind = 'pdf' and v_mime = 'application/pdf' then 'ready'
    when v_asset.kind = 'video' and v_mime in ('video/mp4', 'video/webm') then 'ready'
    else 'failed'
  end;
  update public.lesson_assets set status = v_status where id = p_asset_id;
  return v_status;
end
$$;
revoke all on function public.finish_lesson_upload(uuid, boolean) from public, anon, authenticated;
grant execute on function public.finish_lesson_upload(uuid, boolean) to authenticated;

-- Đồng bộ đăng ký tải với xuất bản, kể cả khi hai yêu cầu đến cùng lúc.
create function app.lesson_media_draft_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if new.storage_key ~ ('^' || new.workspace_id::text || '/' || new.lesson_id::text || '/[a-f0-9-]{36}$') then
    select l.status into v_status from public.lessons l
      where l.id = new.lesson_id and l.workspace_id = new.workspace_id and l.deleted_at is null
      for no key update;
    if v_status is null or v_status = 'published' then
      raise exception 'LESSON_UPLOAD_REQUIRES_UNPUBLISHED' using errcode = 'P0001';
    end if;
  end if;
  return new;
end
$$;
create trigger lesson_media_draft_guard before insert on public.lesson_assets
for each row execute function app.lesson_media_draft_guard();
