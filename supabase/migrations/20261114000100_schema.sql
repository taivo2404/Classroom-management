-- =============================================================================
-- ClassHub — Migration 1/3: schema (PRD v0.2, mục 11)
-- 22 bảng ERD v2 + 1 bảng vận hành (invite_attempts, BR-09).
-- Quy ước: mọi bảng tenant có workspace_id; khóa ngoại giữa các bảng tenant là
-- khóa kép (workspace_id, id) nên KHÔNG thể trỏ chéo workspace (SEC-07).
-- Giá trị enum dùng text + CHECK để migration dễ sửa hơn kiểu ENUM của Postgres.
-- =============================================================================

create schema if not exists app;   -- hàm nội bộ, KHÔNG nằm trong schema được PostgREST công khai

-- -----------------------------------------------------------------------------
-- Trigger dùng chung
-- -----------------------------------------------------------------------------
create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function app.lock_workspace_id() returns trigger
language plpgsql as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'WORKSPACE_ID_IMMUTABLE' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Danh tính và tenant
-- -----------------------------------------------------------------------------
create table public.users (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text,
  full_name     text,
  phone         text,
  platform_role text not null default 'user' check (platform_role in ('user', 'admin')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index users_email_key on public.users (lower(email)) where email is not null;

create table public.workspaces (
  id            uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references public.users (id) on delete restrict,
  name          text not null check (length(btrim(name)) > 0),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.students (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id),
  user_id      uuid references public.users (id) on delete set null,   -- null khi chưa liên kết tài khoản
  full_name    text not null check (length(btrim(full_name)) > 0),
  email        text,
  phone        text,
  student_code text,
  status       text not null default 'active' check (status in ('active', 'archived')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, user_id),        -- một tài khoản tối đa một hồ sơ mỗi workspace (NULL không tính trùng)
  unique (workspace_id, student_code)
);
create index students_user_idx  on public.students (user_id) where user_id is not null;
create index students_email_idx on public.students (workspace_id, lower(email));

-- -----------------------------------------------------------------------------
-- 2. Lớp học
-- -----------------------------------------------------------------------------
create table public.classes (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id),
  name         text not null check (length(btrim(name)) > 0),
  description  text,
  capacity     int check (capacity is null or capacity > 0),            -- null = không giới hạn
  join_mode    text not null default 'approval' check (join_mode in ('auto', 'approval')),
  status       text not null default 'active' check (status in ('active', 'archived')),
  archived_at  timestamptz,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workspace_id, id)
);
create index classes_ws_idx on public.classes (workspace_id) where deleted_at is null;

create table public.class_members (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  class_id     uuid not null,
  student_id   uuid not null,
  status       text not null default 'active' check (status in ('active', 'paused', 'removed')),
  source       text not null default 'teacher' check (source in ('teacher', 'excel', 'code', 'purchase')),
  joined_at    timestamptz not null default now(),
  removed_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (class_id, student_id),
  foreign key (workspace_id, class_id)   references public.classes  (workspace_id, id),
  foreign key (workspace_id, student_id) references public.students (workspace_id, id)
);
create index class_members_student_idx on public.class_members (student_id);
create index class_members_active_idx  on public.class_members (class_id) where status = 'active';

create table public.invite_codes (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  class_id     uuid not null,
  code         text not null unique check (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),   -- Crockford base32 (BR-09)
  status       text not null default 'active' check (status in ('active', 'revoked', 'expired')),
  expires_at   timestamptz,
  max_uses     int check (max_uses is null or max_uses > 0),
  used_count   int not null default 0 check (used_count >= 0),
  created_by   uuid references public.users (id) on delete set null,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, class_id) references public.classes (workspace_id, id)
);
create index invite_codes_class_idx on public.invite_codes (class_id);

create table public.join_requests (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null,
  class_id           uuid not null,
  invite_code_id     uuid,
  user_id            uuid not null references public.users (id) on delete cascade,
  matched_student_id uuid,
  match_basis        text not null default 'none' check (match_basis in ('email', 'phone', 'none')),
  status             text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by         uuid references public.users (id) on delete set null,
  decided_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (workspace_id, class_id)           references public.classes      (workspace_id, id),
  foreign key (workspace_id, invite_code_id)     references public.invite_codes (workspace_id, id),
  foreign key (workspace_id, matched_student_id) references public.students     (workspace_id, id)
);
create unique index join_requests_one_pending on public.join_requests (class_id, user_id) where status = 'pending';
create index join_requests_user_idx on public.join_requests (user_id);

create table public.invite_attempts (          -- bảng vận hành cho giới hạn thử mã (BR-09), không thuộc ERD
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index invite_attempts_idx on public.invite_attempts (user_id, attempted_at desc);

create table public.class_sessions (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  class_id     uuid not null,
  title        text not null,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  status       text not null default 'scheduled' check (status in ('scheduled', 'held', 'cancelled')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (workspace_id, id),
  foreign key (workspace_id, class_id) references public.classes (workspace_id, id)
);
create index class_sessions_class_idx on public.class_sessions (class_id, starts_at);

create table public.attendance (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  session_id   uuid not null,
  student_id   uuid not null,
  status       text not null check (status in ('present', 'absent', 'late', 'excused')),
  note         text,
  marked_by    uuid references public.users (id) on delete set null,
  marked_at    timestamptz not null default now(),
  unique (session_id, student_id),
  foreign key (workspace_id, session_id) references public.class_sessions (workspace_id, id),
  foreign key (workspace_id, student_id) references public.students       (workspace_id, id)
);
create index attendance_student_idx on public.attendance (student_id);

-- -----------------------------------------------------------------------------
-- 3. Khóa học
-- -----------------------------------------------------------------------------
create table public.courses (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id),
  created_by   uuid references public.users (id) on delete set null,
  title        text not null check (length(btrim(title)) > 0),
  description  text,
  cover_url    text,
  status       text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workspace_id, id)
);
create index courses_ws_idx on public.courses (workspace_id) where deleted_at is null;

create table public.course_sections (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  course_id    uuid not null,
  title        text not null,
  position     int  not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, id, course_id),
  foreign key (workspace_id, course_id) references public.courses (workspace_id, id)
);
create index course_sections_course_idx on public.course_sections (course_id, position);

create table public.lessons (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  course_id    uuid not null,
  section_id   uuid not null,
  title        text not null,
  position     int  not null default 0,
  status       text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workspace_id, id),
  -- bài học phải thuộc đúng chương VÀ đúng khóa của chương đó
  foreign key (workspace_id, section_id, course_id)
    references public.course_sections (workspace_id, id, course_id)
);
create index lessons_course_idx on public.lessons (course_id, position) where deleted_at is null;

create table public.lesson_assets (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  lesson_id         uuid not null,
  kind              text not null check (kind in ('video', 'pdf', 'file')),
  storage_key       text,
  provider_asset_id text,
  status            text not null default 'uploading' check (status in ('uploading', 'processing', 'ready', 'failed')),
  duration_sec      int check (duration_sec is null or duration_sec >= 0),
  size_bytes        bigint check (size_bytes is null or size_bytes >= 0),
  retired_at        timestamptz,                       -- asset lỗi đã được giáo viên bỏ qua (EX-13)
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, lesson_id) references public.lessons (workspace_id, id)
);
create index lesson_assets_lesson_idx on public.lesson_assets (lesson_id);

create table public.class_courses (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  class_id     uuid not null,
  course_id    uuid not null,
  status       text not null default 'active' check (status in ('active', 'removed')),
  assigned_at  timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (workspace_id, class_id)  references public.classes (workspace_id, id),
  foreign key (workspace_id, course_id) references public.courses (workspace_id, id)
);
create unique index class_courses_one_active on public.class_courses (class_id, course_id) where status = 'active';

-- -----------------------------------------------------------------------------
-- 4. Bán khóa học
-- -----------------------------------------------------------------------------
create table public.course_offerings (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  course_id     uuid not null,
  class_id      uuid,
  kind          text not null check (kind in ('self_paced', 'class_bound')),
  title         text not null,
  price_vnd     bigint not null check (price_vnd >= 0),
  access_days   int check (access_days is null or access_days > 0),   -- null = vĩnh viễn (AP-02)
  status        text not null default 'draft' check (status in ('draft', 'on_sale', 'closed')),
  sale_starts_at timestamptz,
  sale_ends_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((kind = 'class_bound') = (class_id is not null)),
  check (sale_starts_at is null or sale_ends_at is null or sale_ends_at > sale_starts_at),
  unique (workspace_id, id),
  foreign key (workspace_id, course_id) references public.courses (workspace_id, id),
  foreign key (workspace_id, class_id)  references public.classes (workspace_id, id)
);
create index course_offerings_course_idx on public.course_offerings (course_id);

create table public.orders (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  offering_id    uuid not null,
  student_id     uuid not null,
  buyer_user_id  uuid not null references public.users (id),
  price_vnd      bigint not null check (price_vnd >= 0),               -- chụp lúc tạo đơn (BR-07)
  status         text not null default 'pending_payment' check (status in (
                   'pending_payment', 'awaiting_verification', 'needs_review', 'confirmed',
                   'rejected', 'cancelled', 'partially_refunded', 'refunded')),
  transfer_code  text not null unique,
  expires_at     timestamptz,
  confirmed_at   timestamptz,
  confirmed_by   uuid references public.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, offering_id) references public.course_offerings (workspace_id, id),
  foreign key (workspace_id, student_id)  references public.students         (workspace_id, id)
);
-- BR-04: tối đa một đơn MỞ cho mỗi (học sinh, gói)
create unique index orders_one_open on public.orders (student_id, offering_id)
  where status in ('pending_payment', 'awaiting_verification', 'needs_review');
create index orders_student_idx on public.orders (student_id);
create index orders_ws_status_idx on public.orders (workspace_id, status);

create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  order_id     uuid not null,
  amount_vnd   bigint not null check (amount_vnd > 0),
  method       text not null default 'bank_transfer' check (method in ('bank_transfer')),
  bank_ref     text,
  proof_url    text,
  status       text not null default 'reported' check (status in ('reported', 'matched', 'mismatch', 'rejected')),
  reported_by  uuid references public.users (id) on delete set null,
  verified_by  uuid references public.users (id) on delete set null,
  verified_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, bank_ref),       -- một giao dịch ngân hàng không dùng cho hai đơn (NULL không tính trùng)
  foreign key (workspace_id, order_id) references public.orders (workspace_id, id)
);
create index payments_order_idx on public.payments (order_id);

create table public.refunds (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  order_id      uuid not null,
  payment_id    uuid not null,
  amount_vnd    bigint not null check (amount_vnd > 0),
  revoke_access boolean not null default false,
  reason        text,
  created_by    uuid references public.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  foreign key (workspace_id, order_id)   references public.orders   (workspace_id, id),
  foreign key (workspace_id, payment_id) references public.payments (workspace_id, id)
);
create index refunds_order_idx on public.refunds (order_id);

-- -----------------------------------------------------------------------------
-- 5. Quyền truy cập: nguồn sự thật duy nhất (AP-01)
-- -----------------------------------------------------------------------------
create table public.course_access_grants (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  student_id    uuid not null,
  course_id     uuid not null,
  source        text not null check (source in ('purchase', 'class', 'manual')),
  order_id      uuid,
  class_id      uuid,
  -- khóa duy nhất cần một giá trị không NULL; cột sinh sẵn thay cho chỉ mục biểu thức để ON CONFLICT gọn
  ref_id        uuid generated always as
                  (coalesce(order_id, class_id, '00000000-0000-0000-0000-000000000000'::uuid)) stored,
  status        text not null default 'active' check (status in ('active', 'revoked')),
  granted_at    timestamptz not null default now(),
  expires_at    timestamptz,                         -- null = vĩnh viễn
  revoked_at    timestamptz,
  revoke_reason text check (revoke_reason in ('refund', 'left_class', 'manual', 'course_unassigned')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((source = 'purchase' and order_id is not null and class_id is null)
      or (source = 'class'    and class_id is not null and order_id is null)
      or (source = 'manual'   and order_id is null     and class_id is null)),
  check ((status = 'revoked') = (revoked_at is not null)),
  unique (student_id, course_id, source, ref_id),
  foreign key (workspace_id, student_id) references public.students (workspace_id, id),
  foreign key (workspace_id, course_id)  references public.courses  (workspace_id, id),
  foreign key (workspace_id, order_id)   references public.orders   (workspace_id, id),
  foreign key (workspace_id, class_id)   references public.classes  (workspace_id, id)
);
create index grants_lookup_idx on public.course_access_grants (student_id, course_id) where status = 'active';
create index grants_order_idx  on public.course_access_grants (order_id) where order_id is not null;
create index grants_class_idx  on public.course_access_grants (class_id, course_id) where class_id is not null;

-- -----------------------------------------------------------------------------
-- 6. Theo dõi học tập
-- -----------------------------------------------------------------------------
create table public.lesson_progress (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null,
  student_id         uuid not null,
  lesson_id          uuid not null,
  status             text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  watched_sec_unique int not null default 0 check (watched_sec_unique >= 0),
  last_position_sec  int not null default 0 check (last_position_sec >= 0),
  completed_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (student_id, lesson_id),
  foreign key (workspace_id, student_id) references public.students (workspace_id, id),
  foreign key (workspace_id, lesson_id)  references public.lessons  (workspace_id, id)
);
create index lesson_progress_lesson_idx on public.lesson_progress (lesson_id);

create table public.video_watch_segments (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  student_id   uuid not null,
  lesson_id    uuid not null,
  asset_id     uuid not null,
  start_sec    int not null,
  end_sec      int not null,
  device_id    text,
  created_at   timestamptz not null default now(),
  check (start_sec >= 0 and start_sec < end_sec),
  foreign key (workspace_id, student_id) references public.students      (workspace_id, id),
  foreign key (workspace_id, lesson_id)  references public.lessons       (workspace_id, id),
  foreign key (workspace_id, asset_id)   references public.lesson_assets (workspace_id, id)
);
create index watch_segments_idx on public.video_watch_segments (student_id, asset_id);

-- -----------------------------------------------------------------------------
-- 7. Kiểm soát: nhật ký chỉ thêm (BR-12)
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid references public.workspaces (id),     -- null với sự kiện nền tảng
  actor_user_id uuid,        -- KHÔNG đặt FK: nhật ký phải tồn tại sau khi tài khoản bị xóa
  actor_role    text not null check (actor_role in ('teacher', 'student', 'admin', 'system')),
  action        text not null,
  entity_type   text not null,
  entity_id     uuid,
  reason        text,
  diff          jsonb,
  created_at    timestamptz not null default now()
);
create index audit_ws_idx on public.audit_logs (workspace_id, created_at desc);
create index audit_entity_idx on public.audit_logs (entity_type, entity_id);

-- -----------------------------------------------------------------------------
-- Gắn trigger dùng chung
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  -- workspace_id bất biến trên mọi bảng tenant
  foreach t in array array[
    'students','classes','class_members','invite_codes','join_requests','class_sessions','attendance',
    'courses','course_sections','lessons','lesson_assets','class_courses','course_offerings','orders',
    'payments','refunds','course_access_grants','lesson_progress','video_watch_segments'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function app.lock_workspace_id()',
      t || '_lock_ws', t);
  end loop;

  -- updated_at
  foreach t in array array[
    'users','workspaces','students','classes','class_members','join_requests','class_sessions',
    'courses','course_sections','lessons','lesson_assets','class_courses','course_offerings','orders',
    'payments','course_access_grants','lesson_progress'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function app.touch_updated_at()',
      t || '_touch', t);
  end loop;
end $$;
