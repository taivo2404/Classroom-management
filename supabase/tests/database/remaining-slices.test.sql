begin;
create extension if not exists pgtap with schema extensions;
grant execute on all functions in schema extensions to authenticated;
set local search_path = extensions, public;
select plan(14);

insert into auth.users (id,email,email_confirmed_at,raw_user_meta_data) values
 ('d4000000-0000-4000-8000-000000000001','teacher@slices.test',now(),'{"account_type":"teacher"}'),
 ('d4000000-0000-4000-8000-000000000002','student@slices.test',now(),'{"account_type":"student"}'),
 ('d4000000-0000-4000-8000-000000000003','admin@slices.test',now(),'{"account_type":"teacher"}');
update public.users set platform_role='admin' where id='d4000000-0000-4000-8000-000000000003';
insert into public.workspaces(id,owner_user_id,name,slug) values
 ('d4000000-0000-4000-8000-000000000004','d4000000-0000-4000-8000-000000000001','Lớp kiểm thử','remaining-slices-test');
insert into public.classes(id,workspace_id,name,capacity) values
 ('d4000000-0000-4000-8000-000000000005','d4000000-0000-4000-8000-000000000004','Lớp kiểm thử',2);
insert into public.class_sessions(id,workspace_id,class_id,title,starts_at,ends_at) values
 ('d4000000-0000-4000-8000-000000000006','d4000000-0000-4000-8000-000000000004','d4000000-0000-4000-8000-000000000005','Buổi thử',now(),now()+interval '1 hour');

set local role authenticated;
set local request.jwt.claim.sub='d4000000-0000-4000-8000-000000000001';
select is(
 public.import_class_students('d4000000-0000-4000-8000-000000000005',
  '[{"row_number":2,"full_name":"Nguyễn Một","email":"one@slices.test","phone":"0900000001","student_code":"001"},
    {"row_number":3,"full_name":"Nguyễn Trùng","email":"ONE@slices.test","student_code":"002"},
    {"row_number":4,"full_name":"Nguyễn Hai","student_code":"003"},
    {"row_number":5,"full_name":"Nguyễn Ba","student_code":"004"}]'),
 '[{"row_number":2,"ok":true},{"row_number":3,"ok":false,"error":"DUPLICATE"},{"row_number":4,"ok":true},{"row_number":5,"ok":false,"error":"CLASS_FULL"}]'::jsonb,
 'Excel trả kết quả từng dòng và áp dụng sĩ số');
select is((select count(*) from public.students where student_code in ('002','004')),0::bigint,'Dòng lỗi không để lại hồ sơ mồ côi');
select lives_ok($$select public.save_attendance('d4000000-0000-4000-8000-000000000006',
  (select id from public.students where student_code='001'),'late','Đi muộn')$$,'Điểm danh được thành viên');
select lives_ok($$select public.save_attendance('d4000000-0000-4000-8000-000000000006',
  (select id from public.students where student_code='001'),'present',null)$$,'Có thể sửa điểm danh');
select is((select marked from public.class_learning_report('d4000000-0000-4000-8000-000000000005')
  where full_name='Nguyễn Một'),1::bigint,'Sửa điểm danh không tạo bản ghi trùng');
select is((select attended from public.class_learning_report('d4000000-0000-4000-8000-000000000005')
  where full_name='Nguyễn Một'),1::bigint,'Báo cáo đếm lượt có mặt');
select lives_ok($$insert into public.workspace_payment_settings values
 ('d4000000-0000-4000-8000-000000000004','Ngân hàng thử','00001234','GIÁO VIÊN')
 on conflict (workspace_id) do update set workspace_id=excluded.workspace_id, account_number=excluded.account_number$$,
 'Lưu được cấu hình nhận tiền với vai trò giáo viên');
select lives_ok($$select public.log_student_export('d4000000-0000-4000-8000-000000000004',2)$$,'Có ghi nhật ký xuất báo cáo');

set local request.jwt.claim.sub='d4000000-0000-4000-8000-000000000002';
select is((select count(*) from public.class_learning_report('d4000000-0000-4000-8000-000000000005')),0::bigint,'Học sinh không đọc báo cáo lớp');
select is((select count(*) from public.workspace_payment_settings),0::bigint,'Học sinh không đọc trực tiếp cấu hình ngân hàng');
select throws_ok($$select public.get_signable_lesson_key(null,null)$$,'42501',null,'Token học sinh không đọc khóa lưu trữ');

set local request.jwt.claim.sub='d4000000-0000-4000-8000-000000000003';
do $$ begin perform set_config('classhub_test.support', public.admin_open_support_session(
 'd4000000-0000-4000-8000-000000000004','Kiểm tra xuất dữ liệu')::text,true); end $$;
select ok(exists (select from public.read_support_audit(current_setting('classhub_test.support')::uuid)
 where action='export.students'),'Quản trị viên đọc được nhật ký theo phiên hỗ trợ');
set local request.jwt.claim.sub='d4000000-0000-4000-8000-000000000002';
select is((select count(*) from public.read_support_audit(current_setting('classhub_test.support')::uuid)),0::bigint,
 'Người khác không dùng được mã phiên hỗ trợ');

reset role;
select ok(not has_table_privilege('classhub_media_signer', 'public.students', 'SELECT'),
 'Vai trò ký không được đọc hồ sơ học sinh');
select * from finish();
rollback;
