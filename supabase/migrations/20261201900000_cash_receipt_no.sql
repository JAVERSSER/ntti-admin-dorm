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
