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
