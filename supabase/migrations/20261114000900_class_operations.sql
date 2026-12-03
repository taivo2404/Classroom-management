create function public.save_attendance(p_session_id uuid, p_student_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_session public.class_sessions%rowtype;
begin
  select s.* into v_session from public.class_sessions s
  join public.classes c on c.id = s.class_id and c.workspace_id = s.workspace_id
  where s.id = p_session_id and s.status <> 'cancelled' and c.deleted_at is null
    and app.is_workspace_owner(s.workspace_id)
  for no key update of s;
  if not found or p_status not in ('present', 'absent', 'late', 'excused') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.class_members m where m.class_id = v_session.class_id and m.student_id = p_student_id
      and (m.status = 'active' or exists (select 1 from public.attendance a
        where a.session_id = p_session_id and a.student_id = p_student_id))
  ) then raise exception 'NOT_CLASS_MEMBER' using errcode = 'P0001'; end if;
  insert into public.attendance (workspace_id, session_id, student_id, status, note)
  values (v_session.workspace_id, p_session_id, p_student_id, p_status, nullif(trim(p_note), ''))
  on conflict (session_id, student_id) do update set status = excluded.status, note = excluded.note;
end
$$;
revoke all on function public.save_attendance(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.save_attendance(uuid,uuid,text,text) to authenticated;

-- Kiểm lại trùng lặp ngay khi ghi và lưu hồ sơ + thành viên trong cùng giao dịch.
create function public.import_class_students(p_class_id uuid, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_class public.classes%rowtype; v_row record; v_student uuid;
  v_result jsonb := '[]'::jsonb;
begin
  select * into v_class from public.classes where id = p_class_id and deleted_at is null and status = 'active';
  if not found or not app.is_workspace_owner(v_class.workspace_id) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 200 then
    raise exception 'INVALID_ROWS' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_class.workspace_id::text || ':excel', 0));
  for v_row in select * from jsonb_to_recordset(p_rows) as r(
    row_number int, full_name text, email text, phone text, student_code text
  ) loop
    begin
      if coalesce(length(trim(v_row.full_name)),0) not between 1 and 160
         or length(v_row.email) > 254 or length(v_row.phone) > 40 or length(v_row.student_code) > 80 then
        raise exception 'INVALID_ROW' using errcode = 'P0001';
      end if;
      if exists (select 1 from public.students where workspace_id = v_class.workspace_id and
         ((nullif(trim(v_row.email), '') is not null and lower(email) = lower(trim(v_row.email)))
         or (nullif(trim(v_row.student_code), '') is not null and student_code = trim(v_row.student_code)))) then
        raise exception 'DUPLICATE' using errcode = 'P0001';
      end if;
      insert into public.students(workspace_id, full_name, email, phone, student_code)
      values (v_class.workspace_id, trim(v_row.full_name), nullif(trim(v_row.email), ''), nullif(trim(v_row.phone), ''), nullif(trim(v_row.student_code), ''))
      returning id into v_student;
      insert into public.class_members(workspace_id,class_id, student_id, source)
      values (v_class.workspace_id,v_class.id, v_student, 'excel');
      v_result := v_result || jsonb_build_array(jsonb_build_object('row_number',v_row.row_number,'ok',true));
    exception when unique_violation then
      v_result := v_result || jsonb_build_array(jsonb_build_object('row_number',v_row.row_number,'ok',false,'error','DUPLICATE'));
    when sqlstate 'P0001' then
      v_result := v_result || jsonb_build_array(jsonb_build_object('row_number',v_row.row_number,'ok',false,'error',sqlerrm));
    end;
  end loop;
  return v_result;
end
$$;
revoke all on function public.import_class_students(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.import_class_students(uuid,jsonb) to authenticated;
