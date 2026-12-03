-- =============================================================================
-- Monthly bills: expenses paid every month (security guard, cleaning, …).
-- Each bill remembers its category, remark, amount and who is paid. The Expenses
-- page lists the bills for the month shown, marks the ones already recorded, and
-- records the others in one click. Nothing is added automatically: an expense is
-- money really paid, so the admin records each bill.
--
-- * recurring_expenses            the monthly bills
-- * dorm_expenses.recurring_id    the bill an expense was recorded from (optional)
--
-- Run this before deploying the admin version with the Monthly bills box.
-- Safe to run more than once.
-- =============================================================================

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

notify pgrst, 'reload schema';
