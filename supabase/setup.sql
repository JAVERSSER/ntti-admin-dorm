-- =============================================================================
-- DormPay — ONE-FILE SETUP for a NEW Supabase database.
-- Supabase → SQL Editor → paste this whole file → Run.
--
-- = the migrations/ files + seed.sql in one file. If you add a migration later,
-- add it here too.
--
-- RUN IT ONCE, on a new, empty database. A second run stops with
-- "type admin_role already exists". On a database that already has DormPay, run
-- only the missing files in migrations/ (fix-database.sql, section 1, finds them).
--
-- After it runs:
--   1. Authentication → Providers: keep Email on, turn OFF sign-ups.
--   2. Put the project URL and keys in admin/.env.local and user/.env.local.
--   3. cd admin && npm install && npm run create-admin -- you@dorm.com "Name" 'strong-password'
-- =============================================================================


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261125100000_schema.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- DormPay — complete database schema
--
-- Replaces the 10 earlier migration files (backup: _backup/old-migrations-2026-11-25.tar.gz).
-- On a NEW, empty Supabase project: run this file, then ../seed.sql.
-- On the EXISTING project: do not run this file. Run ../cleanup-old-tables.sql once.
--
-- Tables
--   admins               who may sign in to the admin app
--   app_settings         one row: dormitory name + payment QR image
--   institutions         schools in the form's "Student at" list
--   rooms                rooms in the form's "Room" list
--   grades               grades in the form's "Grade" list
--   payment_submissions  each payment screenshot a resident uploads
--   dorm_residents       roster of who lives in which room (paid / not paid)
--   audit_logs           history of admin changes (written by triggers only)
-- Storage buckets
--   payment-slips        private: payment screenshots
--   payment-qr           public:  the QR image shown on the form
-- =============================================================================


-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------
create type public.admin_role as enum ('super_admin', 'admin');

-- Keeps updated_at current on every update.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;


-- ---------------------------------------------------------------------------
-- admins (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.admins (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null unique,
  full_name   text not null check (char_length(trim(full_name)) between 2 and 120),
  role        public.admin_role not null default 'admin',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger admins_updated_at before update on public.admins
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------------
-- Authorization helpers (used by every RLS policy below)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where id = auth.uid() and is_active);
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where id = auth.uid() and is_active and role = 'super_admin');
$$;

create or replace function public.assert_admin()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
end;
$$;

-- Settings → Profile: an admin may change their own display name.
create or replace function public.update_my_profile(p_full_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  if p_full_name is null or char_length(trim(p_full_name)) not between 2 and 120 then
    raise exception 'Name must be 2–120 characters' using errcode = 'check_violation';
  end if;
  update public.admins set full_name = trim(p_full_name) where id = auth.uid();
end;
$$;

-- A super admin cannot deactivate or demote themselves (prevents lock-out).
create or replace function public.guard_admin_self_change()
returns trigger
language plpgsql
as $$
begin
  if old.id = auth.uid() and (new.is_active = false or new.role <> old.role) then
    raise exception 'You cannot deactivate or change the role of your own account' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger admins_guard_self before update on public.admins
  for each row execute function public.guard_admin_self_change();


-- ---------------------------------------------------------------------------
-- audit_logs (append-only history of admin changes)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid,
  actor_email  text,
  action       text not null,
  entity_type  text not null,
  entity_id    uuid,
  old_data     jsonb,
  new_data     jsonb,
  reason       text,
  created_at   timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx  on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx   on public.audit_logs (actor_id);

create or replace function public.audit_logs_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_logs is append-only';
end;
$$;
create trigger audit_logs_no_update before update or delete on public.audit_logs
  for each row execute function public.audit_logs_immutable();

-- Writes one audit_logs row per insert / update / delete on the table it is attached to.
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
  v_old   jsonb;
  v_new   jsonb;
  v_id    text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old) - 'updated_at'; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new) - 'updated_at'; end if;

  -- Skip no-op updates.
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;

  if v_actor is not null then
    select email into v_email from public.admins where id = v_actor;
  end if;

  v_id := coalesce(v_new ->> 'id', v_old ->> 'id');

  insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, old_data, new_data)
  values (
    v_actor,
    coalesce(v_email, case when v_actor is null then 'system' end),
    lower(tg_op),
    tg_table_name,
    -- app_settings has id = 1, not a uuid.
    case when v_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_id::uuid end,
    v_old,
    v_new
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_admins after insert or update or delete on public.admins
  for each row execute function public.audit_row_change();


-- ---------------------------------------------------------------------------
-- app_settings (single row, id = 1)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  id               smallint primary key default 1 check (id = 1),
  dormitory_name   text not null default 'Dormitory' check (char_length(trim(dormitory_name)) between 2 and 120),
  payment_qr_path  text,
  updated_at       timestamptz not null default now(),
  updated_by       uuid references public.admins (id) on delete set null
);
create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();
create trigger audit_app_settings after update on public.app_settings
  for each row execute function public.audit_row_change();

insert into public.app_settings (id) values (1) on conflict (id) do nothing;


-- ---------------------------------------------------------------------------
-- institutions ("Student at" list)
-- ---------------------------------------------------------------------------
create table public.institutions (
  id          uuid primary key default gen_random_uuid(),
  code        text not null check (code ~ '^[A-Z0-9_-]{2,20}$'),
  name        text not null check (char_length(trim(name)) between 2 and 160),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index institutions_code_key on public.institutions (code);
create unique index institutions_name_key on public.institutions (lower(name));
create trigger institutions_updated_at before update on public.institutions
  for each row execute function public.set_updated_at();
create trigger audit_institutions after insert or update or delete on public.institutions
  for each row execute function public.audit_row_change();


-- ---------------------------------------------------------------------------
-- rooms ("Room" list)
-- ---------------------------------------------------------------------------
create table public.rooms (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 1 and 40),
  phone       text check (phone is null or char_length(phone) <= 30),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index rooms_name_key on public.rooms (lower(name));
create trigger rooms_updated_at before update on public.rooms
  for each row execute function public.set_updated_at();
create trigger audit_rooms after insert or update or delete on public.rooms
  for each row execute function public.audit_row_change();


-- ---------------------------------------------------------------------------
-- grades ("Grade" list)
-- ---------------------------------------------------------------------------
create table public.grades (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 1 and 40),
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index grades_name_key on public.grades (lower(name));
create trigger grades_updated_at before update on public.grades
  for each row execute function public.set_updated_at();
create trigger audit_grades after insert or update or delete on public.grades
  for each row execute function public.audit_row_change();


-- ---------------------------------------------------------------------------
-- payment_submissions
-- Room / grade / institution are text snapshots, so a later rename never
-- changes what the resident actually submitted.
-- ---------------------------------------------------------------------------
create table public.payment_submissions (
  id            uuid primary key default gen_random_uuid(),
  reference     text not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  room          text not null check (char_length(trim(room)) between 1 and 40),
  student_name  text not null check (char_length(trim(student_name)) between 2 and 120),
  grade         text not null check (char_length(trim(grade)) between 1 and 40),
  institution   text not null check (char_length(trim(institution)) between 1 and 160),
  slip_path     text not null,
  -- The month paid for, stored as its first day (dormitory local time).
  for_month     date not null default date_trunc('month', now() at time zone 'Asia/Phnom_Penh')::date
                constraint payment_submissions_for_month_first_day check (extract(day from for_month) = 1),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note    text check (admin_note is null or char_length(admin_note) <= 500),
  reviewed_by   uuid references public.admins (id) on delete set null,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index payment_submissions_reference_key on public.payment_submissions (reference);
create index payment_submissions_created_idx   on public.payment_submissions (created_at desc);
create index payment_submissions_status_idx    on public.payment_submissions (status);
create index payment_submissions_name_idx      on public.payment_submissions (lower(student_name));
create index payment_submissions_for_month_idx on public.payment_submissions (for_month, created_at desc);
create trigger payment_submissions_updated_at before update on public.payment_submissions
  for each row execute function public.set_updated_at();
create trigger audit_payment_submissions after update on public.payment_submissions
  for each row execute function public.audit_row_change();


-- ---------------------------------------------------------------------------
-- dorm_residents (roster: who lives in which room)
-- The Residents page matches each row to that month's payment_submissions.
-- ---------------------------------------------------------------------------
create table public.dorm_residents (
  id           uuid primary key default gen_random_uuid(),
  room         text not null check (char_length(trim(room)) between 1 and 40),
  full_name    text not null check (char_length(trim(full_name)) between 2 and 120),
  phone        text check (phone is null or char_length(phone) <= 30),
  degree       text check (degree is null or char_length(degree) <= 80),
  major        text check (major is null or char_length(major) <= 160),
  grade        text check (grade is null or char_length(grade) <= 40),
  institution  text check (institution is null or char_length(institution) <= 160),
  note         text check (note is null or char_length(note) <= 500),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index dorm_residents_room_name_key on public.dorm_residents (lower(room), lower(full_name));
create index dorm_residents_room_idx on public.dorm_residents (room);
create trigger dorm_residents_updated_at before update on public.dorm_residents
  for each row execute function public.set_updated_at();
create trigger audit_dorm_residents after insert or update or delete on public.dorm_residents
  for each row execute function public.audit_row_change();


-- ---------------------------------------------------------------------------
-- Row Level Security: only active admins can read or change data.
-- The user app writes with the service-role key from its server, which
-- bypasses RLS; anonymous visitors get nothing.
-- ---------------------------------------------------------------------------
alter table public.admins              enable row level security;
alter table public.app_settings        enable row level security;
alter table public.institutions        enable row level security;
alter table public.rooms               enable row level security;
alter table public.grades              enable row level security;
alter table public.payment_submissions enable row level security;
alter table public.dorm_residents      enable row level security;
alter table public.audit_logs          enable row level security;

-- admins: every admin sees the team; only super admins change it.
create policy admins_select on public.admins for select to authenticated using (public.is_admin());
create policy admins_insert on public.admins for insert to authenticated with check (public.is_super_admin());
create policy admins_update on public.admins for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy app_settings_select on public.app_settings for select to authenticated using (public.is_admin());
create policy app_settings_update on public.app_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Lists: no hard deletes (hide with is_active instead).
create policy institutions_select on public.institutions for select to authenticated using (public.is_admin());
create policy institutions_insert on public.institutions for insert to authenticated with check (public.is_admin());
create policy institutions_update on public.institutions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy rooms_select on public.rooms for select to authenticated using (public.is_admin());
create policy rooms_insert on public.rooms for insert to authenticated with check (public.is_admin());
create policy rooms_update on public.rooms for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy grades_select on public.grades for select to authenticated using (public.is_admin());
create policy grades_insert on public.grades for insert to authenticated with check (public.is_admin());
create policy grades_update on public.grades for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Submissions: admins read and review; only the user app's server inserts.
create policy payment_submissions_select on public.payment_submissions for select to authenticated
  using (public.is_admin());
create policy payment_submissions_update on public.payment_submissions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy dorm_residents_select on public.dorm_residents for select to authenticated using (public.is_admin());
create policy dorm_residents_insert on public.dorm_residents for insert to authenticated with check (public.is_admin());
create policy dorm_residents_update on public.dorm_residents for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy dorm_residents_delete on public.dorm_residents for delete to authenticated using (public.is_admin());

create policy audit_logs_select on public.audit_logs for select to authenticated using (public.is_admin());


-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon, public;

revoke insert, delete on public.payment_submissions from authenticated;
revoke insert, update, delete on public.audit_logs from authenticated;

grant execute on function public.is_admin(), public.is_super_admin(), public.update_my_profile(text)
  to authenticated;
-- Helper and trigger functions run inside other functions and triggers.
grant execute on function public.assert_admin(), public.set_updated_at(), public.audit_row_change(),
  public.audit_logs_immutable(), public.guard_admin_self_change()
  to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('payment-slips', 'payment-slips', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('payment-qr',    'payment-qr',    true,  5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "admins read payment slips" on storage.objects for select to authenticated
  using (bucket_id = 'payment-slips' and public.is_admin());

create policy "admins manage payment qr" on storage.objects for all to authenticated
  using (bucket_id = 'payment-qr' and public.is_admin())
  with check (bucket_id = 'payment-qr' and public.is_admin());


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261125200000_admins_delete_policy.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- Let super admins remove other administrators (never themselves), so the
-- delete runs under the caller's session and the audit log records who did it.
drop policy if exists admins_delete on public.admins;
create policy admins_delete on public.admins for delete to authenticated
  using (public.is_super_admin() and id <> auth.uid());


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261125210000_admins_username.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- Separate sign-in username for administrators (login accepts username or email).
alter table public.admins add column if not exists username text;

-- Backfill from the email's local part, de-duplicated with a suffix if needed.
update public.admins a
set username = sub.u
from (
  select id,
         case when row_number() over (partition by base order by created_at) = 1 then base
              else base || row_number() over (partition by base order by created_at) end as u
  from (select id, created_at,
               left(regexp_replace(lower(split_part(email, '@', 1)), '[^a-z0-9._-]', '', 'g'), 32) as base
        from public.admins) b
) sub
where a.id = sub.id and a.username is null;

alter table public.admins alter column username set not null;
alter table public.admins drop constraint if exists admins_username_format;
alter table public.admins add constraint admins_username_format
  check (username ~ '^[a-z0-9._-]{3,32}$');
create unique index if not exists admins_username_key on public.admins (username);


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261128100000_payway_dynamic_qr.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Dynamic ABA PayWay KHQR (replaces the static QR image + screenshot upload).
--
-- * app_settings.monthly_fee_usd   the amount every dynamic QR asks for (set in admin Settings)
-- * payway_transactions            one row per generated QR, until it is paid or expires
-- * payment_submissions            paid PayWay transactions land here as 'approved'; no screenshot
--
-- Safe to run more than once (parts of it may already exist).
-- =============================================================================

alter table public.app_settings
  add column if not exists monthly_fee_usd numeric(10, 2)
    check (monthly_fee_usd is null or monthly_fee_usd between 0.01 and 100000);

-- New submissions are confirmed by PayWay, so they have no screenshot.
alter table public.payment_submissions alter column slip_path drop not null;
alter table public.payment_submissions
  add column if not exists amount         numeric(10, 2),
  add column if not exists currency       text check (currency is null or currency in ('USD', 'KHR')),
  add column if not exists payway_tran_id text,
  add column if not exists payway_apv     text,
  add column if not exists paid_at        timestamptz;
-- One submission per PayWay transaction, even if the page and the callback confirm it at the same time.
create unique index if not exists payment_submissions_payway_tran_id_key
  on public.payment_submissions (payway_tran_id) where payway_tran_id is not null;


create table if not exists public.payway_transactions (
  tran_id        text primary key check (char_length(tran_id) between 1 and 20),
  room           text not null,
  student_name   text not null,
  grade          text not null,
  institution    text not null,
  for_month      date not null,
  amount         numeric(10, 2) not null check (amount > 0),
  currency       text not null default 'USD',
  qr_string      text not null,
  qr_image       text not null,               -- data:image/png;base64,… from PayWay
  deeplink       text,
  status         text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  submission_id  uuid references public.payment_submissions (id) on delete set null,
  expires_at     timestamptz not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists payway_transactions_created_idx on public.payway_transactions (created_at);
drop trigger if exists payway_transactions_updated_at on public.payway_transactions;
create trigger payway_transactions_updated_at before update on public.payway_transactions
  for each row execute function public.set_updated_at();

-- Only the user app's server (service role) writes; admins may read.
alter table public.payway_transactions enable row level security;
drop policy if exists payway_transactions_select on public.payway_transactions;
create policy payway_transactions_select on public.payway_transactions for select to authenticated
  using (public.is_admin());
revoke all on public.payway_transactions from anon;
revoke insert, update, delete on public.payway_transactions from authenticated;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261128200000_admins_username_case.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- Allow capital letters in admin usernames (e.g. "Admin").
-- Uniqueness and sign-in stay case-insensitive: "Admin" and "admin" are the same name.
alter table public.admins drop constraint if exists admins_username_format;
alter table public.admins add constraint admins_username_format
  check (username ~ '^[A-Za-z0-9._-]{3,32}$');
drop index if exists public.admins_username_key;
create unique index admins_username_key on public.admins (lower(username));


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261129100000_dorm_expenses.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Expenses: money the dormitory spends (security, cleaning, new equipment, …).
-- Shown on the Expenses page and subtracted from "Collected" on the Payments page.
-- Unlike payments, expenses are never deleted automatically.
--
-- Safe to run more than once.
-- =============================================================================

create table if not exists public.dorm_expenses (
  id           uuid primary key default gen_random_uuid(),
  category     text not null check (category in ('security', 'cleaning', 'utilities', 'repair', 'equipment', 'other')),
  title        text not null check (char_length(trim(title)) between 2 and 160),
  amount       numeric(10, 2) not null check (amount between 0.01 and 1000000),
  -- The month this expense belongs to, stored as its first day.
  for_month    date not null default date_trunc('month', now() at time zone 'Asia/Phnom_Penh')::date
               constraint dorm_expenses_for_month_first_day check (extract(day from for_month) = 1),
  spent_on     date not null default (now() at time zone 'Asia/Phnom_Penh')::date,
  note         text check (note is null or char_length(note) <= 500),
  created_by   uuid references public.admins (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists dorm_expenses_for_month_idx on public.dorm_expenses (for_month desc);

drop trigger if exists dorm_expenses_updated_at on public.dorm_expenses;
create trigger dorm_expenses_updated_at before update on public.dorm_expenses
  for each row execute function public.set_updated_at();
drop trigger if exists audit_dorm_expenses on public.dorm_expenses;
create trigger audit_dorm_expenses after insert or update or delete on public.dorm_expenses
  for each row execute function public.audit_row_change();

alter table public.dorm_expenses enable row level security;
drop policy if exists dorm_expenses_select on public.dorm_expenses;
drop policy if exists dorm_expenses_insert on public.dorm_expenses;
drop policy if exists dorm_expenses_update on public.dorm_expenses;
drop policy if exists dorm_expenses_delete on public.dorm_expenses;
create policy dorm_expenses_select on public.dorm_expenses for select to authenticated using (public.is_admin());
create policy dorm_expenses_insert on public.dorm_expenses for insert to authenticated with check (public.is_admin());
create policy dorm_expenses_update on public.dorm_expenses for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy dorm_expenses_delete on public.dorm_expenses for delete to authenticated using (public.is_admin());

revoke all on public.dorm_expenses from anon;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261129200000_degrees.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Degrees: the suggestion list for "Degree" on the resident form (Degrees page).
-- Works like grades: hide with is_active instead of deleting.
--
-- Safe to run more than once.
-- =============================================================================

create table if not exists public.degrees (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 1 and 80),
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists degrees_name_key on public.degrees (lower(name));

drop trigger if exists degrees_updated_at on public.degrees;
create trigger degrees_updated_at before update on public.degrees
  for each row execute function public.set_updated_at();
drop trigger if exists audit_degrees on public.degrees;
create trigger audit_degrees after insert or update or delete on public.degrees
  for each row execute function public.audit_row_change();

alter table public.degrees enable row level security;
drop policy if exists degrees_select on public.degrees;
drop policy if exists degrees_insert on public.degrees;
drop policy if exists degrees_update on public.degrees;
create policy degrees_select on public.degrees for select to authenticated using (public.is_admin());
create policy degrees_insert on public.degrees for insert to authenticated with check (public.is_admin());
create policy degrees_update on public.degrees for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.degrees from anon;

-- Start with the list that used to be built in.
insert into public.degrees (name, sort_order) values
  ('Bachelor''s degree', 10), ('Associate degree', 20), ('C1', 30), ('C2', 40), ('C3', 50)
on conflict do nothing;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261129300000_majors.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Majors: the list for "Major" on the resident form (Majors page).
-- Works like degrees: hide with is_active instead of deleting.
--
-- Safe to run more than once.
-- =============================================================================

create table if not exists public.majors (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 1 and 160),
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists majors_name_key on public.majors (lower(name));

drop trigger if exists majors_updated_at on public.majors;
create trigger majors_updated_at before update on public.majors
  for each row execute function public.set_updated_at();
drop trigger if exists audit_majors on public.majors;
create trigger audit_majors after insert or update or delete on public.majors
  for each row execute function public.audit_row_change();

alter table public.majors enable row level security;
drop policy if exists majors_select on public.majors;
drop policy if exists majors_insert on public.majors;
drop policy if exists majors_update on public.majors;
create policy majors_select on public.majors for select to authenticated using (public.is_admin());
create policy majors_insert on public.majors for insert to authenticated with check (public.is_admin());
create policy majors_update on public.majors for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.majors from anon;

-- Start with the majors residents already have.
insert into public.majors (name, sort_order)
select distinct on (lower(trim(major))) trim(major), 100
from public.dorm_residents
where major is not null and char_length(trim(major)) between 1 and 160
on conflict do nothing;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261129400000_payway_rate_limit.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Rate limits for the payment form: who made each QR (IP address), so the user
-- app can limit how many QRs one visitor makes. Rows are deleted after 7 days
-- by the admin cleanup, so IP addresses are not kept longer than that.
--
-- Run this BEFORE deploying the user app version that writes client_ip.
-- Safe to run more than once.
-- =============================================================================

alter table public.payway_transactions
  add column if not exists client_ip text check (client_ip is null or char_length(client_ip) <= 64);

create index if not exists payway_transactions_ip_idx
  on public.payway_transactions (client_ip, created_at desc) where client_ip is not null;

-- "Already made a QR this month?" and the per-student limit look up by month and room.
create index if not exists payway_transactions_month_room_idx
  on public.payway_transactions (for_month, lower(room), created_at desc);

-- Rechecks look for pending and failed QRs of the last few days.
create index if not exists payway_transactions_status_idx
  on public.payway_transactions (status, created_at) where status in ('pending', 'failed');


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261129500000_payments_audit_delete.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Payment records are money records: log every insert, update and delete
-- (before, only updates were logged), so a removed payment always leaves a
-- copy of itself in audit_logs.
--
-- Safe to run more than once.
-- =============================================================================

drop trigger if exists audit_payment_submissions on public.payment_submissions;
create trigger audit_payment_submissions after insert or update or delete on public.payment_submissions
  for each row execute function public.audit_row_change();


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261129600000_delete_rejected_payments.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Let admins delete REJECTED payments (test uploads, spam, duplicates), and
-- their screenshots. Approved and pending payments can never be deleted from
-- the admin app. Each delete is still copied to audit_logs by the
-- audit_payment_submissions trigger (with the reason, saved in admin_note first).
--
-- Safe to run more than once.
-- =============================================================================

grant delete on public.payment_submissions to authenticated;

drop policy if exists payment_submissions_delete on public.payment_submissions;
create policy payment_submissions_delete on public.payment_submissions for delete to authenticated
  using (public.is_admin() and status = 'rejected');

drop policy if exists "admins delete payment slips" on storage.objects;
create policy "admins delete payment slips" on storage.objects for delete to authenticated
  using (bucket_id = 'payment-slips' and public.is_admin());


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261129700000_lookup_delete_policies.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- Let admins delete schools, rooms, grades, majors and degrees from the
-- Actions column. Past payments and residents store these as text, so
-- removing a row never breaks existing records.
drop policy if exists institutions_delete on public.institutions;
create policy institutions_delete on public.institutions for delete to authenticated using (public.is_admin());

drop policy if exists rooms_delete on public.rooms;
create policy rooms_delete on public.rooms for delete to authenticated using (public.is_admin());

drop policy if exists grades_delete on public.grades;
create policy grades_delete on public.grades for delete to authenticated using (public.is_admin());

drop policy if exists majors_delete on public.majors;
create policy majors_delete on public.majors for delete to authenticated using (public.is_admin());

drop policy if exists degrees_delete on public.degrees;
create policy degrees_delete on public.degrees for delete to authenticated using (public.is_admin());


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261201100000_payment_closed_dates.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Payment closed days: dates (Phnom Penh time) on which residents cannot make a
-- payment QR, set in admin Settings. Example: the office stops payments on 2 Dec.
--
-- * app_settings.payment_closed_dates  the closed dates (YYYY-MM-DD)
-- * app_settings.payment_closed_note   optional reason shown to residents on those days
--
-- Safe to run more than once.
-- =============================================================================

alter table public.app_settings
  add column if not exists payment_closed_dates date[] not null default '{}',
  add column if not exists payment_closed_note  text
    check (payment_closed_note is null or char_length(payment_closed_note) <= 300);


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261201200000_payment_due_day.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Payment due day: the day of the month by which residents should have paid,
-- set in admin Settings. After that day, residents who still have not paid
-- (no payment, or their payment was rejected) show as "Overdue" on the
-- Residents page. Null = no due day, so nobody is shown as overdue.
--
-- Safe to run more than once.
-- =============================================================================

alter table public.app_settings
  add column if not exists payment_due_day smallint
    check (payment_due_day is null or payment_due_day between 1 and 28);


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261201300000_payway_last_checked.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Never lose a paid QR: remember when an expired QR was last checked with ABA
-- PayWay. The cleanup only deletes a QR that was paid, refused by PayWay, or
-- checked at least one day after it expired and still not paid. Any other QR
-- stays on the admin "Unconfirmed QRs" page until someone checks it with ABA.
--
-- Run this BEFORE deploying the user and admin app versions that use it.
-- Safe to run more than once.
-- =============================================================================

alter table public.payway_transactions
  add column if not exists last_checked_at timestamptz;

-- The Unconfirmed QRs page lists expired, still-pending QRs, oldest expiry first.
create index if not exists payway_transactions_unconfirmed_idx
  on public.payway_transactions (expires_at) where status = 'pending';


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261201400000_payment_periods.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Payment schedule: for each month, the day residents can start paying for it
-- and the last day they can pay for it (Phnom Penh dates), set in admin
-- Settings → Payment schedule. Example: December 2026 opens 25 Nov, closes 10 Dec.
--
-- * app_settings.payment_periods  JSON array of
--     { "month": "2026-12", "opens": "2026-11-25", "closes": "2026-12-10" }
--
-- A month with no entry keeps the built-in rule: payable during that month, and
-- in the first 3 days of the next month. Payment closed days still apply on top.
--
-- Safe to run more than once.
-- =============================================================================

alter table public.app_settings
  add column if not exists payment_periods jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_settings_payment_periods_array') then
    alter table public.app_settings
      add constraint app_settings_payment_periods_array
      check (jsonb_typeof(payment_periods) = 'array' and jsonb_array_length(payment_periods) <= 60);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Default schedule for months that are not scheduled one by one:
--   { "opensDay": 1, "opensIn": "same", "closesDay": 3, "closesIn": "next", "note": null }
-- opensIn: "previous" | "same" month; closesIn: "same" | "next" month. A day past
-- the end of a short month means its last day. Null = the built-in default
-- (open on the 1st of the month before, close on the last day of the month).
-- -----------------------------------------------------------------------------
alter table public.app_settings
  add column if not exists payment_default jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_settings_payment_default_object') then
    alter table public.app_settings
      add constraint app_settings_payment_default_object
      check (payment_default is null or jsonb_typeof(payment_default) = 'object');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Message shown to residents when a month's payment time has ended or payments
-- are closed, e.g. who to contact. Null = the built-in text
-- ("សូមទាក់ទងមកលោក គ្រូ 069297337").
-- -----------------------------------------------------------------------------
alter table public.app_settings
  add column if not exists payment_closed_message text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_settings_payment_closed_message_len') then
    alter table public.app_settings
      add constraint app_settings_payment_closed_message_len
      check (payment_closed_message is null or char_length(payment_closed_message) <= 300);
  end if;
end $$;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261201600000_payment_default_3rd_to_2nd.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Default payment schedule: each month opens on the 3rd and closes on the 2nd of the
-- next month (November is 3 Nov – 2 Dec; the 3rd starts the new payment month).
-- Replaces the saved default; the message residents see (note) is kept.
-- Can also be set in admin Settings → Default schedule. Safe to run more than once.
-- =============================================================================

update public.app_settings
set payment_default = jsonb_build_object(
  'opensDay', 3, 'opensIn', 'same', 'closesDay', 2, 'closesIn', 'next',
  'note', payment_default->'note'
)
where id = 1;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261201700000_late_payments.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Late payments: an admin lets one student pay for a month whose payment time has
-- ended (admin → Late payments → Allow late payment). The student then pays with
-- the usual ABA KHQR on the payment form, and the payment is recorded as LATE.
--
-- * late_payment_allowances   one row per permission: who (room + name), which month,
--                             until when, why, who allowed it, and the payment it led to
--     status  'open'       the student may pay (until allowed_until; after that = expired)
--             'paid'       the student paid; submission_id is the payment
--             'cancelled'  an admin took the permission back before it was used
-- * payment_submissions.is_late / late_allowance_id   the payment was made late
-- * payway_transactions.late_allowance_id             the QR was made under a permission
--
-- Rows are never deleted (no delete policy), so the record stays complete.
-- Run this BEFORE deploying the admin and user versions that use it. Safe to run more than once.
-- =============================================================================

create table if not exists public.late_payment_allowances (
  id              uuid primary key default gen_random_uuid(),
  room            text not null check (char_length(trim(room)) between 1 and 40),
  student_name    text not null check (char_length(trim(student_name)) between 2 and 120),
  -- First day of the month the student may pay for.
  for_month       date not null check (extract(day from for_month) = 1),
  -- The month's normal last day to pay, when the permission was given (for the record).
  original_closes date,
  -- Last day (Phnom Penh) the student may pay under this permission.
  allowed_until   date not null,
  reason          text check (reason is null or char_length(reason) <= 500),
  status          text not null default 'open' check (status in ('open', 'paid', 'cancelled')),
  submission_id   uuid references public.payment_submissions (id) on delete set null,
  paid_at         timestamptz,
  created_by      uuid references public.admins (id) on delete set null,
  cancelled_by    uuid references public.admins (id) on delete set null,
  cancelled_at    timestamptz,
  cancel_reason   text check (cancel_reason is null or char_length(cancel_reason) <= 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists late_payment_allowances_month_idx on public.late_payment_allowances (for_month, status);
create index if not exists late_payment_allowances_created_idx on public.late_payment_allowances (created_at desc);

drop trigger if exists late_payment_allowances_updated_at on public.late_payment_allowances;
create trigger late_payment_allowances_updated_at before update on public.late_payment_allowances
  for each row execute function public.set_updated_at();
drop trigger if exists late_payment_allowances_audit on public.late_payment_allowances;
create trigger late_payment_allowances_audit after insert or update or delete on public.late_payment_allowances
  for each row execute function public.audit_row_change();

-- Admins read, add and change; nobody deletes. The user app's server uses the service role.
alter table public.late_payment_allowances enable row level security;
drop policy if exists late_payment_allowances_select on public.late_payment_allowances;
drop policy if exists late_payment_allowances_insert on public.late_payment_allowances;
drop policy if exists late_payment_allowances_update on public.late_payment_allowances;
create policy late_payment_allowances_select on public.late_payment_allowances for select to authenticated using (public.is_admin());
create policy late_payment_allowances_insert on public.late_payment_allowances for insert to authenticated with check (public.is_admin());
create policy late_payment_allowances_update on public.late_payment_allowances for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.late_payment_allowances from anon;

alter table public.payment_submissions
  add column if not exists is_late boolean not null default false,
  add column if not exists late_allowance_id uuid references public.late_payment_allowances (id) on delete set null;

alter table public.payway_transactions
  add column if not exists late_allowance_id uuid references public.late_payment_allowances (id) on delete set null;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261201800000_cash_payments.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Cash payments: an admin records money a student paid by hand at the office
-- (admin → Payments or Late payments → Record cash payment). It is saved as an
-- approved payment, so the student counts as paid everywhere, and marked as cash.
--
-- * payment_submissions.is_cash       paid in cash to the office
-- * payment_submissions.received_by   the admin who took the money
-- * paid_at                           the day the money was received
-- * is_late (earlier migration)       received after the month's last day to pay
--
-- Admins may add payments only of this kind (no screenshot, no PayWay); everything
-- else is still added only by the user app's server. Each insert goes to audit_logs.
-- Run this after 20261201700000_late_payments.sql. Safe to run more than once.
-- =============================================================================

alter table public.payment_submissions
  add column if not exists is_cash boolean not null default false,
  add column if not exists received_by uuid references public.admins (id) on delete set null;

grant insert on public.payment_submissions to authenticated;
drop policy if exists payment_submissions_insert_cash on public.payment_submissions;
create policy payment_submissions_insert_cash on public.payment_submissions for insert to authenticated
  with check (
    public.is_admin()
    and is_cash
    and slip_path is null
    and payway_tran_id is null
    and received_by = auth.uid()
  );


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261201900000_cash_receipt_no.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Cash receipt numbers: every cash payment gets its own receipt number, counted per
-- year by the day the money was received (Phnom Penh): C-2026-0001, C-2026-0002, …
-- Given by the database when the payment is saved, so two payments never share one
-- and none is skipped by the app. Shown on the receipt and in the admin.
--
-- * payment_submissions.receipt_no   the number (cash payments only; unique)
-- * cash_receipt_counters            last number used in each year
--
-- Existing cash payments get numbers in the order they were recorded.
-- Run this after 20261201800000_cash_payments.sql. Safe to run more than once.
-- =============================================================================

alter table public.payment_submissions add column if not exists receipt_no text;
create unique index if not exists payment_submissions_receipt_no_key
  on public.payment_submissions (receipt_no) where receipt_no is not null;

create table if not exists public.cash_receipt_counters (
  year  integer primary key,
  last  integer not null default 0
);
-- Only the trigger below (security definer) touches it.
alter table public.cash_receipt_counters enable row level security;
revoke all on public.cash_receipt_counters from anon, authenticated;

create or replace function public.next_cash_receipt_no(p_received timestamptz)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year integer := extract(year from (coalesce(p_received, now()) at time zone 'Asia/Phnom_Penh'))::integer;
  v_n    integer;
begin
  -- One row per year, locked while counting, so numbers are never given twice.
  insert into public.cash_receipt_counters as c (year, last) values (v_year, 1)
  on conflict (year) do update set last = c.last + 1
  returning last into v_n;
  return format('C-%s-%s', v_year, lpad(v_n::text, 4, '0'));
end;
$$;
revoke all on function public.next_cash_receipt_no(timestamptz) from public, anon, authenticated;

create or replace function public.set_cash_receipt_no()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_cash and new.receipt_no is null then
    new.receipt_no := public.next_cash_receipt_no(new.paid_at);
  end if;
  return new;
end;
$$;

drop trigger if exists payment_submissions_cash_receipt_no on public.payment_submissions;
create trigger payment_submissions_cash_receipt_no before insert on public.payment_submissions
  for each row execute function public.set_cash_receipt_no();

-- Number the cash payments recorded before this migration, oldest first.
do $$
declare
  r record;
begin
  for r in
    select id, paid_at from public.payment_submissions
    where is_cash and receipt_no is null
    order by coalesce(paid_at, created_at), created_at
  loop
    update public.payment_submissions set receipt_no = public.next_cash_receipt_no(r.paid_at) where id = r.id;
  end loop;
end $$;

-- A receipt number, once given, never changes (it is printed on paper receipts).
create or replace function public.guard_cash_receipt_no()
returns trigger
language plpgsql
as $$
begin
  if old.receipt_no is not null and new.receipt_no is distinct from old.receipt_no then
    raise exception 'A receipt number cannot be changed' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
drop trigger if exists payment_submissions_guard_receipt_no on public.payment_submissions;
create trigger payment_submissions_guard_receipt_no before update on public.payment_submissions
  for each row execute function public.guard_cash_receipt_no();


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261202000000_manual_payments.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Manual payments: besides cash, an admin can add a payment received another way
-- (bank transfer to the office's account, or other), also for a month whose payment
-- time has ended (then it is recorded as late). Admin → Payments → Add payment manually.
--
-- * payment_submissions.manual_method   'cash' | 'bank' | 'other' for payments an admin
--                                        added by hand; null for KHQR and screenshots.
--                                        is_cash stays true only for cash.
-- * receipt numbers per method and year: C-2026-0001 (cash), B-2026-0001 (bank),
--   M-2026-0001 (other). Cash numbers given before this migration are kept and continue.
--
-- Run this after 20261201900000_cash_receipt_no.sql. Safe to run more than once.
-- =============================================================================

alter table public.payment_submissions
  add column if not exists manual_method text check (manual_method is null or manual_method in ('cash', 'bank', 'other'));
update public.payment_submissions set manual_method = 'cash' where is_cash and manual_method is null;

-- Admins may add only manual payments: no screenshot, no PayWay, saved under their own account.
drop policy if exists payment_submissions_insert_cash on public.payment_submissions;
drop policy if exists payment_submissions_insert_manual on public.payment_submissions;
create policy payment_submissions_insert_manual on public.payment_submissions for insert to authenticated
  with check (
    public.is_admin()
    and manual_method is not null
    and is_cash = (manual_method = 'cash')
    and slip_path is null
    and payway_tran_id is null
    and received_by = auth.uid()
  );

-- Receipt counters per prefix and year (the cash counters are copied over once).
create table if not exists public.manual_receipt_counters (
  prefix  text not null check (prefix in ('C', 'B', 'M')),
  year    integer not null,
  last    integer not null default 0,
  primary key (prefix, year)
);
alter table public.manual_receipt_counters enable row level security;
revoke all on public.manual_receipt_counters from anon, authenticated;
insert into public.manual_receipt_counters (prefix, year, last)
select 'C', year, last from public.cash_receipt_counters
on conflict (prefix, year) do update set last = greatest(public.manual_receipt_counters.last, excluded.last);

create or replace function public.next_manual_receipt_no(p_prefix text, p_received timestamptz)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year integer := extract(year from (coalesce(p_received, now()) at time zone 'Asia/Phnom_Penh'))::integer;
  v_n    integer;
begin
  insert into public.manual_receipt_counters as c (prefix, year, last) values (p_prefix, v_year, 1)
  on conflict (prefix, year) do update set last = c.last + 1
  returning last into v_n;
  return format('%s-%s-%s', p_prefix, v_year, lpad(v_n::text, 4, '0'));
end;
$$;
revoke all on function public.next_manual_receipt_no(text, timestamptz) from public, anon, authenticated;

-- Same trigger name as before (20261201900000), now for every manual method.
create or replace function public.set_cash_receipt_no()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.receipt_no is null and (new.manual_method is not null or new.is_cash) then
    new.receipt_no := public.next_manual_receipt_no(
      case coalesce(new.manual_method, 'cash') when 'cash' then 'C' when 'bank' then 'B' else 'M' end,
      new.paid_at
    );
  end if;
  return new;
end;
$$;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> migrations/20261202100000_drop_qr_image.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- Stop storing the QR picture. payway_transactions.qr_image held PayWay's PNG as
-- base64 text (~47 KB a row, ~98% of the table) but nothing ever read it: the
-- user app draws the QR from qr_string (/qr/[tranId]). The column stays, now
-- optional, so an older user app that still sends it keeps working; new QRs
-- leave it empty and the pictures already stored are cleared.
--
-- Run this after 20261202000000_manual_payments.sql. Safe to run more than once.
-- =============================================================================

alter table public.payway_transactions alter column qr_image drop not null;

update public.payway_transactions set qr_image = null where qr_image is not null;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- >>> seed.sql
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>

-- =============================================================================
-- DormPay — starting data for a NEW database (run after migrations/*_schema.sql).
-- Safe to run twice: every insert skips rows that already exist.
-- Everything here can be edited later from the admin app.
-- =============================================================================

insert into public.institutions (code, name) values
  ('NTTI', 'National Technical Training Institute'),
  ('PPI',  'PPI'),
  ('ITI',  'ITI'),
  ('NIEI', 'NIEI')
on conflict do nothing;

insert into public.grades (name, sort_order) values
  ('Year 1', 10), ('Year 2', 20), ('Year 3', 30), ('Year 4', 40), ('Year 5', 50),
  ('C1', 60), ('C2', 70), ('C3', 80)
on conflict do nothing;

-- Rooms and resident roster collected on 2026-11-20 (source: data/residents-2026-11-20.csv).
insert into public.rooms (name) values ('103'),('201'),('203'),('204'),('302'),('303'),('304'),('305'),('307')
on conflict do nothing;

insert into public.dorm_residents (room, full_name, major, grade, institution, note) values
  ('103', 'ជាង ម៉េងស៊ាង', 'អគ្គិសនី', null, null, null),
  ('103', 'វុធ វឌ្ឍនា', 'ថែទាំ និងជួសជុលរថយន្តអគ្គិសនី', null, null, null),
  ('201', 'ម៉ៅ ភារុន', 'វិស្វកម្មរថយន្ត', 'Year 3', null, null),
  ('203', 'អាំ មករា', 'រថយន្ត', 'Year 3', null, 'វគ្គវែង (យប់)'),
  ('203', 'សឿន វង់ថៃ', 'អគ្គិសនី', 'Year 3', null, 'វគ្គវែង (យប់)'),
  ('203', 'ថន សុខមាន', 'អគ្គិសនី', 'Year 2', null, 'វគ្គវែង (យប់)'),
  ('203', 'ចាន់ ដារាវិត', 'ព័ត៌មានវិទ្យា', 'Year 2', null, 'វគ្គវែង (ព្រឹក-រសៀល)'),
  ('203', 'រឹម សុវណ្ណារាជ', 'បរិក្ខាត្រជាក់', 'C2', null, 'វគ្គខ្លី (យប់) · list says both C1 and C2: check'),
  ('203', 'ខិក ឈិត', 'អគ្គិសនី', 'Year 1', null, 'វគ្គវែង (ព្រឹក-រសៀល)'),
  ('203', 'ម៉ាក់ សាមុន', 'រថយន្ត', 'Year 1', null, 'វគ្គវែង (ព្រឹក-រសៀល)'),
  ('203', 'ថុន វិច្ឆិកា', 'រថយន្ត', 'Year 1', null, 'វគ្គវែង (ព្រឹក-រសៀល)'),
  ('203', 'នឿន នុន', 'រថយន្ត', 'Year 1', null, 'វគ្គវែង (ព្រឹក-រសៀល)'),
  ('203', 'អាង តុលា', 'រថយន្ត', 'Year 1', null, 'វគ្គវែង (ព្រឹក-រសៀល)'),
  ('203', 'សុង សេងជួរ', 'រថយន្ត', 'Year 1', null, 'វគ្គវែង (ព្រឹក-រសៀល)'),
  ('203', 'អូន សុីឌីន', 'អគ្គិសនី', 'Year 1', null, 'វគ្គវែង (ព្រឹក-រសៀល)'),
  ('204', 'រឿន ផាប់', 'វិស្វកម្មអគ្គិសនី', 'Year 3', 'NTTI', 'ថ្នាក់បន្ត'),
  ('204', 'ម៉ុត សុវិសាល', 'វិស្វកម្មអគ្គិសនី', 'Year 3', 'ITI', 'ថ្នាក់បន្ត'),
  ('204', 'ថៃ ហាក់វុត្ថា', 'វិស្វកម្មរថយន្ត', 'Year 4', 'ITI', 'ថ្នាក់បន្ត'),
  ('204', 'ស៊ាន ភារិទ្ធិ', null, 'C1', 'ITI', 'សិស្សថ្មី'),
  ('204', 'ហុង ហ៊ាត', 'វិស្វកម្មអគ្គិសនី', 'Year 2', 'ITI', null),
  ('204', 'ជា ជាតិ', 'មេកានិកឧស្សាហកម្ម', 'Year 2', 'ITI', null),
  ('204', 'គូគ សុខកែង', 'មេកានិកឧស្សាហកម្ម', 'Year 2', 'ITI', null),
  ('204', 'ចាវ សុខឌិ', null, 'C1', 'ITI', null),
  ('204', 'ផាត់ សម្ភស្ស', null, 'C1', 'ITI', null),
  ('204', 'គីមហុង លីហ័រ', 'វិស្វកម្មរថយន្ត', 'Year 1', 'ITI', 'សិស្សថ្មី'),
  ('204', 'ជា ជឿន', 'អេឡិចត្រូនិក', 'Year 1', 'NTTI', 'សិស្សថ្មី'),
  ('302', 'ម៉ក់ សុខាត់', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('302', 'ឡាយ គីមឡន', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('302', 'អ៊ាន មករា', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('302', 'ឈុន ប៉ុនរ៉េត', 'ការដំឡើង និងជួសជុលរថយន្ត', null, 'ITI', null),
  ('302', 'ខួច ឃីម', 'ការដំឡើង និងជួសជុលរថយន្ត', null, 'ITI', null),
  ('302', 'ភាព សុផានីត', 'ការដំឡើង និងជួសជុលរថយន្ត', null, 'ITI', null),
  ('302', 'ម៉ិក បូរ៉ា', 'ការដំឡើង និងជួសជុលរថយន្ត', null, 'ITI', null),
  ('302', 'ឈឿម សុគុន', 'វិស្វកម្មអគ្គិសនី', null, 'NTTI', null),
  ('302', 'លាប ទិញលិក', 'វិស្វកម្មអគ្គិសនី', null, 'NTTI', null),
  ('302', 'ភុំ វិបុល', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('302', 'ឡោ បូរី', 'ការដំឡើង និងជួសជុលរថយន្ត', null, 'ITI', null),
  ('302', 'ឡូញ លាវ', 'ការដំឡើង និងជួសជុលរថយន្ត', null, 'ITI', null),
  ('303', 'សារត្ត័ សារ៉ាត់', 'បរិក្ខាត្រជាក់', 'Year 1', null, null),
  ('303', 'វៀន ឆាលី', 'វិស្វកម្មរថយន្ត', 'Year 3', null, null),
  ('303', 'ឆន ឆៃយ៉ា', 'វិស្វកម្មរថយន្ត', 'Year 3', null, null),
  ('303', 'ឆេន ភក្ដី', 'វិស្វកម្មរថយន្ត', 'Year 3', null, null),
  ('303', 'គីម ចំរើន', 'បរិក្ខាត្រជាក់', 'Year 3', null, null),
  ('303', 'យិន ផានិត', null, 'C1', null, null),
  ('303', 'លឹម សុីដេត', 'វិស្វកម្មរថយន្ត', 'Year 2', null, null),
  ('303', 'ច័ន្ទធា ពុទ្ធិឧកញ៉ា', 'វិស្វកម្មរថយន្ត', 'Year 3', null, null),
  ('303', 'ឈួន ភារម្យ', 'វិស្វកម្មរថយន្ត', 'Year 2', null, null),
  ('303', 'ប៊ិវ ប៊ី', 'វិស្វកម្មរថយន្ត', 'Year 3', null, null),
  ('303', 'ដាយ ចាន់ឌី', 'មេកានិកឧស្សាហកម្ម', 'Year 1', null, null),
  ('303', 'ដួន សុខនីម', null, 'C1', null, null),
  ('303', 'ភី រដ្ឋា', null, 'C1', null, null),
  ('303', 'ទួ សុជាតា', 'ថែទាំ និងជួសជុលរថយន្តអគ្គិសនី', 'Year 1', null, null),
  ('304', 'គាន លឹមហាក់', 'ការដំឡើង និងជួសជុលរថយន្ត', 'Year 3', 'ITI', null),
  ('304', 'ម៉ាន់ វិម៉ូត', 'ព័ត៌មានវិទ្យា (IT)', 'Year 3', 'NTTI', null),
  ('304', 'ហេង ធីឬទ្ធិ', 'ព័ត៌មានវិទ្យា (IT)', 'Year 3', 'NTTI', null),
  ('304', 'អ៊ី ស៊េន', 'មេកានិកឧស្សាហកម្ម', 'Year 2', 'ITI', null),
  ('304', 'ថុន ថាង', 'អគ្គិសនី', 'Year 2', 'ITI', null),
  ('304', 'នាក់ ប៉ាត់', 'មេកានិកឧស្សាហកម្ម', 'Year 2', 'ITI', null),
  ('304', 'ភោគ ពិសិទ្ធ', 'អគ្គិសនី', 'Year 1', 'ITI', null),
  ('304', 'ឆន ប្រាក់ឈុនឆាង', 'អគ្គិសនី', 'Year 1', 'ITI', null),
  ('304', 'នី ចាន់ណា', 'អគ្គិសនី', 'Year 1', 'ITI', null),
  ('304', 'ទុយ រិទ្ធី', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('304', 'សុផា លីហាំង', 'មេកានិករថយន្ត', 'Year 1', 'ITI', null),
  ('304', 'សារ៉ាត់ វឌ្ឍនា', 'ថែទាំ និងជួសជុលរថយន្តអគ្គិសនី', 'Year 1', 'ITI', null),
  ('304', 'លី គិតម៉េង', 'វិស្វកម្មអគ្គិសនី', 'Year 1', 'PPI', null),
  ('304', 'ធីម ម៉េងឃ័ង', 'បរិក្ខាត្រជាក់', 'Year 2', 'ITI', null),
  ('305', 'សឿន ឆវ័ន្ត', 'បរិក្ខាត្រជាក់', 'Year 3', 'ITI', null),
  ('305', 'អ៊ួង ចាន់ត្រឿន', 'បរិក្ខាត្រជាក់', 'Year 3', 'ITI', null),
  ('305', 'ឆន ជាលី', 'វិស្វកម្មអគ្គិសនី', 'Year 2', 'ITI', null),
  ('305', 'ឃឹម រស្មី', 'មេកានិកឧស្សាហកម្ម', 'Year 2', 'ITI', null),
  ('305', 'សុវណ្ណមុនី សុខលាប', 'បរិក្ខាត្រជាក់', 'Year 3', 'ITI', null),
  ('305', 'រ៉ុម សេងហ៊ុយ', 'វិស្វកម្មរថយន្ត', 'Year 1', 'ITI', null),
  ('305', 'ព្រឹម សូរិយា', 'វិស្វកម្មរថយន្ត', 'Year 1', 'ITI', null),
  ('305', 'សួន លីហៀង', 'វិស្វកម្មអគ្គិសនី', 'Year 1', 'ITI', null),
  ('305', 'អ៊ុល គីមធឿន', 'មេកានិកឧស្សាហកម្ម', 'Year 1', 'ITI', null),
  ('305', 'អឿន ចាន់នី', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('307', 'ឈាវ វិឈាន', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('307', 'ឈាប ណាំឈៀវ', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('307', 'ឡេន ណាប៊ិន', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('307', 'នាម ខាវី', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('307', 'រើន សារ៉ុម', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('307', 'សួង សុភាវ័ន្ត', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('307', 'ហឿន សុភាន់', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('307', 'យ៉ន វត្តី', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('307', 'អាន សុឃេន', 'ថែទាំ និងជួសជុលរថយន្តទំនើប និងរថយន្តអគ្គិសនី', 'Year 1', 'ITI', null),
  ('307', 'សែត សិរីរតនះ', 'បរិក្ខាត្រជាក់', 'Year 1', 'ITI', null),
  ('307', 'ចេង ច័ន្ទ', 'ជួសជុលរថយន្ត', 'Year 1', 'ITI', null),
  ('307', 'ដារ៉ា កិត្យាពណ្ណារិទ្ធ', 'ថែទាំ និងជួសជុលរថយន្តទំនើប និងរថយន្តអគ្គិសនី', 'Year 1', 'ITI', null)
on conflict do nothing;

-- Residents whose grade was written as C1/C2/C3 also get that as their degree.
update public.dorm_residents
   set degree = upper(trim(grade))
 where degree is null and grade ~* '^\s*C[1-3]\s*$';


-- ---------------------------------------------------------------------------
-- Payment QR on/off switch (20261202200000_payment_qr_switch.sql)
-- * app_settings.payment_qr_enabled  false = residents cannot make new payment QRs
-- ---------------------------------------------------------------------------
alter table public.app_settings
  add column if not exists payment_qr_enabled boolean not null default true;


-- ---------------------------------------------------------------------------
-- Payment schedule history removed (20261202300000_drop_payment_schedule_history.sql)
-- ---------------------------------------------------------------------------
drop table if exists public.payment_schedule_history cascade;


-- ---------------------------------------------------------------------------
-- Expense payee (20261202400000_expense_payee.sql)
-- * dorm_expenses.payee_name  optional: who was paid
-- ---------------------------------------------------------------------------
alter table public.dorm_expenses
  add column if not exists payee_name text check (payee_name is null or char_length(payee_name) <= 120);
-- A role column was tried and dropped: remove it where it was already added.
alter table public.dorm_expenses drop column if exists payee_role;


-- ---------------------------------------------------------------------------
-- Expense categories typed by hand (20261202500000_expense_custom_categories.sql)
-- * dorm_expenses.category  a built-in key or any name up to 60 letters
-- ---------------------------------------------------------------------------
alter table public.dorm_expenses drop constraint if exists dorm_expenses_category_check;
alter table public.dorm_expenses drop constraint if exists dorm_expenses_category_length;
alter table public.dorm_expenses
  add constraint dorm_expenses_category_length check (char_length(trim(category)) between 1 and 60);

-- ---------------------------------------------------------------------------
-- Audit log cleanup (20261202600000_audit_logs_purge.sql)
-- * purge_audit_logs(keep, include_deleted_payments)  SQL Editor only
-- ---------------------------------------------------------------------------
create or replace function public.audit_logs_immutable()
returns trigger
language plpgsql
as $$
begin
  -- purge_audit_logs() sets this flag for its own transaction only.
  if tg_op = 'DELETE' and current_setting('dormpay.audit_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'audit_logs is append-only';
end;
$$;

create or replace function public.purge_audit_logs(
  p_older_than               interval default interval '1 year',
  p_include_deleted_payments boolean  default false
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  if p_older_than is null or p_older_than < interval '90 days' then
    raise exception 'Keep at least 90 days of audit logs (asked to keep %)', p_older_than;
  end if;

  perform set_config('dormpay.audit_purge', 'on', true);

  delete from public.audit_logs
  where created_at < now() - p_older_than
    and (p_include_deleted_payments
         or not (entity_type = 'payment_submissions' and action = 'delete'));
  get diagnostics v_deleted = row_count;

  perform set_config('dormpay.audit_purge', 'off', true);
  return v_deleted;
end;
$$;

revoke all on function public.purge_audit_logs(interval, boolean) from public, anon, authenticated;
grant execute on function public.purge_audit_logs(interval, boolean) to service_role;


-- ---------------------------------------------------------------------------
-- Room head (20261202700000_room_head.sql)
-- * rooms.head_resident_id  optional: the resident who heads the room
-- ---------------------------------------------------------------------------
alter table public.rooms
  add column if not exists head_resident_id uuid references public.dorm_residents(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Monthly bills (20261203100000_recurring_expenses.sql)
-- * recurring_expenses            expenses paid every month (security, cleaning, …)
-- * dorm_expenses.recurring_id    the bill an expense was recorded from
-- ---------------------------------------------------------------------------
create table if not exists public.recurring_expenses (
  id           uuid primary key default gen_random_uuid(),
  category     text not null check (char_length(trim(category)) between 1 and 60),
  title        text not null check (char_length(trim(title)) between 2 and 160),
  amount       numeric(10, 2) not null check (amount between 0.01 and 1000000),
  payee_name   text check (payee_name is null or char_length(payee_name) <= 120),
  note         text check (note is null or char_length(note) <= 500),
  -- First month the bill is due, stored as its first day: earlier months do not list it.
  start_month  date not null default date_trunc('month', now() at time zone 'Asia/Phnom_Penh')::date
               constraint recurring_expenses_start_month_first_day check (extract(day from start_month) = 1),
  created_by   uuid references public.admins (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

drop trigger if exists recurring_expenses_updated_at on public.recurring_expenses;
create trigger recurring_expenses_updated_at before update on public.recurring_expenses
  for each row execute function public.set_updated_at();
drop trigger if exists audit_recurring_expenses on public.recurring_expenses;
create trigger audit_recurring_expenses after insert or update or delete on public.recurring_expenses
  for each row execute function public.audit_row_change();

alter table public.recurring_expenses enable row level security;
drop policy if exists recurring_expenses_select on public.recurring_expenses;
drop policy if exists recurring_expenses_insert on public.recurring_expenses;
drop policy if exists recurring_expenses_update on public.recurring_expenses;
drop policy if exists recurring_expenses_delete on public.recurring_expenses;
create policy recurring_expenses_select on public.recurring_expenses for select to authenticated using (public.is_admin());
create policy recurring_expenses_insert on public.recurring_expenses for insert to authenticated with check (public.is_admin());
create policy recurring_expenses_update on public.recurring_expenses for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy recurring_expenses_delete on public.recurring_expenses for delete to authenticated using (public.is_admin());
revoke all on public.recurring_expenses from anon;

-- The bill an expense was recorded from. Stopping (deleting) a bill keeps its expenses.
alter table public.dorm_expenses
  add column if not exists recurring_id uuid references public.recurring_expenses (id) on delete set null;
-- A bill is recorded at most once per month.
create unique index if not exists dorm_expenses_recurring_month_key
  on public.dorm_expenses (recurring_id, for_month) where recurring_id is not null;

-- Tell the API about the new tables and columns right away.
notify pgrst, 'reload schema';


-- ---------------------------------------------------------------------------
-- One QR at a time per student and month (20261206200000_qr_create_locks.sql)
-- * qr_create_locks  held while the user app makes a QR, so a double tap on a
--                    slow connection cannot make two PayWay transactions
-- ---------------------------------------------------------------------------
create table if not exists public.qr_create_locks (
  key        text primary key check (char_length(key) between 1 and 300),
  created_at timestamptz not null default now()
);

alter table public.qr_create_locks enable row level security;
revoke all on public.qr_create_locks from anon, authenticated;

notify pgrst, 'reload schema';


-- ---------------------------------------------------------------------------
-- Keep-alive ping for the GitHub workflow (20261206100000_keepalive_rpc.sql)
-- * keepalive()  returns only `true`, so the publishable key can keep the free
--                project awake without reading any data
-- ---------------------------------------------------------------------------
create or replace function public.keepalive()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform 1 from public.payment_submissions limit 1;
  return true;
end;
$$;

revoke all on function public.keepalive() from public, anon, authenticated;
grant execute on function public.keepalive() to anon;

-- Tell the API about the new function right away.
notify pgrst, 'reload schema';
