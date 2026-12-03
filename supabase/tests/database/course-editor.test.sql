begin;
create extension if not exists pgtap with schema extensions;
grant execute on all functions in schema extensions to authenticated;
set local search_path = extensions, public;
select plan(11);

insert into auth.users (id, email, raw_user_meta_data) values
  ('c3000000-0000-4000-8000-000000000001', 'coursesteacher@test.example', '{"account_type":"teacher"}'),
  ('c3000000-0000-4000-8000-000000000002', 'coursesstudent@test.example', '{"account_type":"student"}');
insert into public.workspaces (id, owner_user_id, name, slug) values
  ('c3000000-0000-4000-8000-000000000003', 'c3000000-0000-4000-8000-000000000001', 'Lớp kiểm thử', 'course-editor-test');

set local role authenticated;
set local request.jwt.claim.sub = 'c3000000-0000-4000-8000-000000000001';
insert into public.courses (workspace_id, title, category, objectives, audience)
values ('c3000000-0000-4000-8000-000000000003', 'Đại số', 'Toán', 'Giải phương trình', 'Lớp 8');
insert into public.course_sections (workspace_id, course_id, title, position)
select workspace_id, id, 'Chương 1', 0 from public.courses where title = 'Đại số';
insert into public.lessons (workspace_id, course_id, section_id, title, position)
select workspace_id, course_id, id, 'Bài 1', 0 from public.course_sections where title = 'Chương 1';

select throws_ok($$update public.lessons set status = 'published' where title = 'Bài 1'$$,
  'P0001', 'LESSON_HAS_NO_ASSET', 'Bài nháp phải có học liệu');
insert into public.lesson_assets (workspace_id, lesson_id, kind, storage_key)
select workspace_id, id, 'pdf', workspace_id::text || '/' || id::text || '/c3000000-0000-4000-8000-000000000004'
from public.lessons where title = 'Bài 1';
select throws_ok($$update public.lessons set status = 'published' where title = 'Bài 1'$$,
  'P0001', 'LESSON_ASSET_NOT_READY', 'Học liệu đang tải chặn xuất bản');

select lives_ok($$
  insert into storage.objects (bucket_id, name, metadata)
  select 'lesson-media', storage_key, '{"mimetype":"application/pdf"}'::jsonb
  from public.lesson_assets where storage_key like '%000000000004'
$$, 'Chủ workspace được tải đúng đường dẫn đã đăng ký');
select is((select count(*) from storage.objects where bucket_id = 'lesson-media'), 0::bigint, 'Không cấp quyền đọc tệp đang tải');
select is((select public.finish_lesson_upload(id, true) from public.lesson_assets where storage_key like '%000000000004'),
  'ready', 'RPC xác nhận học liệu có tệp phù hợp');
select is((select count(*) from storage.objects where bucket_id = 'lesson-media'), 1::bigint, 'Chủ workspace đọc được tệp sẵn sàng');

select lives_ok($$update public.lessons set status = 'published' where title = 'Bài 1'$$, 'Xuất bản bài có PDF sẵn sàng');
select throws_ok($$
  insert into public.lesson_assets (workspace_id, lesson_id, kind, storage_key)
  select workspace_id, id, 'video', workspace_id::text || '/' || id::text || '/c3000000-0000-4000-8000-000000000005'
  from public.lessons where title = 'Bài 1'
$$, 'P0001', 'LESSON_UPLOAD_REQUIRES_UNPUBLISHED', 'Không đăng ký tải cho bài đang xuất bản');

do $$ begin
  perform set_config('classhub_test.asset_id', id::text, true)
  from public.lesson_assets where storage_key like '%000000000004';
end $$;
set local request.jwt.claim.sub = 'c3000000-0000-4000-8000-000000000002';
select is((select count(*) from storage.objects where bucket_id = 'lesson-media'), 0::bigint, 'Học sinh không đọc trực tiếp tệp');
select throws_ok($$select public.finish_lesson_upload(current_setting('classhub_test.asset_id')::uuid, true)$$,
  'P0001', 'ASSET_NOT_FOUND', 'RPC từ chối người ngoài workspace');

set local request.jwt.claim.sub = 'c3000000-0000-4000-8000-000000000001';
update public.lessons set status = 'hidden' where title = 'Bài 1';
select is((select count(*) from storage.objects where bucket_id = 'lesson-media'), 0::bigint, 'Bài ẩn không cho đọc tệp');
select * from finish();
rollback;
