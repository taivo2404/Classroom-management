-- Việc chặn đơn quá hạn vẫn áp dụng khi tác vụ định kỳ chưa chạy.
create function app.guard_payment_deadline() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'pending_payment' and new.status in ('awaiting_verification', 'needs_review')
     and old.expires_at <= now() then
    raise exception 'ORDER_EXPIRED' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger guard_payment_deadline before update of status on public.orders
for each row execute function app.guard_payment_deadline();

-- Chỉ xử lý đơn quá hạn của người mua hoặc của workspace hiện tại.
create function public.expire_visible_orders()
returns void language sql security definer set search_path = '' as $$
  update public.orders o set status = 'cancelled'
  where o.status = 'pending_payment' and o.expires_at <= now()
    and auth.uid() is not null and (o.buyer_user_id = auth.uid() or app.is_workspace_owner(o.workspace_id))
$$;
revoke all on function public.expire_visible_orders() from public, anon, authenticated;
grant execute on function public.expire_visible_orders() to authenticated;

-- Giáo viên cần biết người xin vào lớp nhưng không có quyền đọc bảng người dùng toàn hệ thống.
create function public.pending_class_requests(p_class_id uuid)
returns table (id uuid, full_name text, email text, matched_student_id uuid, match_basis text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, u.full_name, u.email, r.matched_student_id, r.match_basis, r.created_at
  from public.join_requests r join public.users u on u.id = r.user_id
  join public.classes c on c.id = r.class_id and c.workspace_id = r.workspace_id
  where r.class_id = p_class_id and r.status = 'pending' and c.deleted_at is null
    and app.is_workspace_owner(r.workspace_id)
  order by r.created_at,r.id
$$;
revoke all on function public.pending_class_requests(uuid) from public, anon, authenticated;
grant execute on function public.pending_class_requests(uuid) to authenticated;

create function public.set_video_duration(p_asset_id uuid, p_duration int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_duration is null or p_duration not between 1 and 999999 then
    raise exception 'INVALID_DURATION' using errcode = 'P0001';
  end if;
  update public.lesson_assets a set duration_sec = p_duration
  from public.lessons l, public.courses c
  where a.id = p_asset_id and a.kind = 'video' and a.duration_sec is null and a.retired_at is null
    and a.lesson_id = l.id and l.deleted_at is null and l.course_id = c.id and c.deleted_at is null
    and app.is_workspace_owner(a.workspace_id);
  if not found then raise exception 'ASSET_NOT_FOUND' using errcode = 'P0001'; end if;
end $$;
revoke all on function public.set_video_duration(uuid,int) from public, anon, authenticated;
grant execute on function public.set_video_duration(uuid,int) to authenticated;
