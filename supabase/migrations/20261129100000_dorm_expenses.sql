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
