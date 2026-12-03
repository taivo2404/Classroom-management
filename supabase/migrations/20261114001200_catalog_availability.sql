-- EX-06/07: chỉ trả thông tin của gói đang mở bán. Tên lớp và trạng thái
-- nhận học sinh được công khai theo gói, không trả danh sách hay sĩ số lớp.
create function public.catalog_offering_availability(p_course_id uuid)
returns table (offering_id uuid, class_name text, class_full boolean)
language sql stable security definer set search_path = '' as $$
  select o.id, c.name,
    not public.offering_seats_open(o.id) and not app.is_active_member_of_class(c.id)
  from public.course_offerings o
  left join public.classes c on c.id = o.class_id and c.workspace_id = o.workspace_id
  where o.course_id = p_course_id
    and app.offering_is_open(o.id)
    and exists (select 1 from public.users u where u.id = auth.uid() and u.account_type = 'student')
$$;

revoke all on function public.catalog_offering_availability(uuid) from public, anon, authenticated;
grant execute on function public.catalog_offering_availability(uuid) to authenticated;
