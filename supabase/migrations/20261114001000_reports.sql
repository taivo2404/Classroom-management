create function public.class_learning_report(p_class_id uuid)
returns table (student_id uuid, full_name text, member_status text, attended bigint, marked bigint,
  completed bigint, lessons bigint)
language sql stable security invoker set search_path = '' as $$
  with members as (
    select m.student_id, m.status, s.full_name from public.class_members m
    join public.students s on s.id = m.student_id and s.workspace_id = m.workspace_id
    join public.classes c on c.id = m.class_id and c.workspace_id = m.workspace_id
    where m.class_id = p_class_id and c.deleted_at is null and app.is_workspace_owner(m.workspace_id)
  ), attendance as (
    select a.student_id, count(*) filter (where a.status in ('present','late')) as attended, count(*) as marked
    from public.attendance a
    join public.class_sessions s on s.id = a.session_id and s.workspace_id = a.workspace_id
    where s.class_id = p_class_id and s.status <> 'cancelled'
    group by a.student_id
  ), lesson_set as (
    select l.id from public.class_courses cc
    join public.courses c on c.id = cc.course_id and c.workspace_id = cc.workspace_id
    join public.lessons l on l.course_id = c.id and l.workspace_id = c.workspace_id
    where cc.class_id = p_class_id and cc.status = 'active' and c.deleted_at is null
      and l.deleted_at is null and l.status = 'published'
  ), done as (
    select p.student_id, count(*) as completed from public.lesson_progress p
    join lesson_set l on l.id = p.lesson_id where p.status = 'completed' group by p.student_id
  )
  select m.student_id,m.full_name,m.status,coalesce(a.attended,0),coalesce(a.marked,0),
    coalesce(d.completed,0),(select count(*) from lesson_set)
  from members m left join attendance a on a.student_id = m.student_id
  left join done d on d.student_id = m.student_id
  order by m.full_name,m.student_id
$$;

create function public.course_learning_report(p_course_id uuid)
returns table (student_id uuid, full_name text, has_access boolean, completed bigint, started bigint, lessons bigint)
language sql stable security invoker set search_path = '' as $$
  with enrolled as (
    select g.student_id,s.full_name,
      bool_or(g.status = 'active' and (g.expires_at is null or g.expires_at > now())) as has_access
    from public.course_access_grants g join public.students s on s.id = g.student_id and s.workspace_id = g.workspace_id
    join public.courses c on c.id = g.course_id and c.workspace_id = g.workspace_id
    where g.course_id = p_course_id and c.deleted_at is null and app.is_workspace_owner(g.workspace_id)
    group by g.student_id,s.full_name
  ), lesson_set as (
    select l.id from public.lessons l where l.course_id = p_course_id and l.status = 'published' and l.deleted_at is null
  ), progress as (
    select p.student_id, count(*) filter (where p.status = 'completed') as completed,
      count(*) filter (where p.status <> 'not_started') as started
    from public.lesson_progress p join lesson_set l on l.id = p.lesson_id group by p.student_id
  )
  select e.student_id,e.full_name,e.has_access,coalesce(p.completed,0),coalesce(p.started,0),(select count(*) from lesson_set)
  from enrolled e left join progress p on p.student_id = e.student_id order by e.full_name,e.student_id
$$;
revoke all on function public.class_learning_report(uuid), public.course_learning_report(uuid) from public, anon, authenticated;
grant execute on function public.class_learning_report(uuid), public.course_learning_report(uuid) to authenticated;
