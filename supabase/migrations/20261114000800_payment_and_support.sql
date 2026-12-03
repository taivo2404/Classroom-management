create table public.workspace_payment_settings (
  workspace_id uuid primary key references public.workspaces(id),
  bank_name text not null check (length(trim(bank_name)) between 1 and 120),
  account_number text not null check (account_number ~ '^[0-9]{4,30}$'),
  account_name text not null check (length(trim(account_name)) between 1 and 120)
);
alter table public.workspace_payment_settings enable row level security;
revoke all on public.workspace_payment_settings from public, anon, authenticated;
grant select, insert, update (bank_name, account_number, account_name) on public.workspace_payment_settings to authenticated;
create policy payment_settings_read on public.workspace_payment_settings for select to authenticated
using (app.is_workspace_owner(workspace_id));
create policy payment_settings_insert on public.workspace_payment_settings for insert to authenticated
with check (app.is_workspace_owner(workspace_id));
create policy payment_settings_update on public.workspace_payment_settings for update to authenticated
using (app.is_workspace_owner(workspace_id)) with check (app.is_workspace_owner(workspace_id));

create function public.get_order_bank(p_order_id uuid)
returns table (bank_name text, account_number text, account_name text)
language sql stable security definer set search_path = '' as $$
  select s.bank_name, s.account_number, s.account_name
  from public.orders o join public.workspace_payment_settings s on s.workspace_id = o.workspace_id
  where o.id = p_order_id and (o.buyer_user_id = auth.uid() or app.is_workspace_owner(o.workspace_id))
$$;
revoke all on function public.get_order_bank(uuid) from public, anon, authenticated;
grant execute on function public.get_order_bank(uuid) to authenticated;

-- Cổng hỗ trợ chỉ đọc nhật ký của đúng workspace đã mở và ghi lý do.
create function public.read_support_audit(p_session_id uuid)
returns table (id uuid, action text, actor_role text, entity_type text, reason text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.id, l.action, l.actor_role, l.entity_type, l.reason, l.created_at
  from public.audit_logs s join public.audit_logs l on l.workspace_id = s.workspace_id
  where s.id = p_session_id and s.actor_user_id = auth.uid() and s.actor_role = 'admin'
    and s.action = 'support.open' and s.created_at > now() - interval '15 minutes'
    and app.is_platform_admin()
  order by l.created_at desc, l.id limit 100
$$;
revoke all on function public.read_support_audit(uuid) from public, anon, authenticated;
grant execute on function public.read_support_audit(uuid) to authenticated;

-- PostgREST dùng UPSERT cả khóa workspace, trigger giữ khóa bất biến.
grant update (workspace_id) on public.workspace_payment_settings to authenticated;
create trigger lock_workspace_id before update on public.workspace_payment_settings
for each row execute function app.lock_workspace_id();
