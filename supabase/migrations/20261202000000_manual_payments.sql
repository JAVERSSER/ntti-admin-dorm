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
