-- =============================================================================
-- CHỈ DÙNG ĐỂ CHẠY THỬ TRÊN POSTGRES THƯỜNG (supabase/tests/run_local.sh).
-- Supabase thật đã có sẵn tất cả những thứ dưới đây; KHÔNG đưa file này vào migration.
-- Mô phỏng: vai trò anon/authenticated/service_role, schema auth, auth.uid(),
-- trigger tạo public.users, và quyền mặc định "mở toàn bộ" của Supabase
-- (để chứng minh các migration của ta tự thu hẹp quyền lại).
-- =============================================================================
do $$
begin
  if not exists (select from pg_roles where rolname = 'anon')          then create role anon          nologin noinherit; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select from pg_roles where rolname = 'service_role')  then create role service_role  nologin noinherit bypassrls; end if;
end $$;

create schema if not exists auth;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;

create table auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text,
  phone              text,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now()
);

create or replace function auth.uid() returns uuid
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

grant usage on schema auth       to anon, authenticated, service_role;
grant usage on schema extensions to anon, authenticated, service_role;
grant usage on schema public     to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Quyền mặc định của Supabase: bảng/hàm mới trong public mở cho cả anon và authenticated
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- Chỉ mô phỏng các cột được dùng trong migration học liệu.
create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  bucket_id text not null references storage.buckets(id), name text not null, metadata jsonb,
  primary key (bucket_id, name)
);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select, insert on storage.objects to authenticated;
