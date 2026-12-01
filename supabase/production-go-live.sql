-- =============================================================================
-- DormPay — GO-LIVE script for the PRODUCTION Supabase database.
-- Supabase → SQL Editor → paste this whole file → Run.
--
-- Run it ONCE, after the database already has every migration
-- (new database: run setup.sql first; existing database: run any missing
-- files from migrations/ in filename order first).
--
-- What it does:
--   1. Checks the database is up to date (stops with an error if a migration is missing).
--   2. Deletes TEST data only: QRs whose tran_id starts with "TEST" and payments
--      recorded by "Simulate payment" (apv = TEST / note "TEST PAYMENT").
--      Real payments are never touched. Each deleted payment is still copied
--      to audit_logs by the audit trigger.
--   3. Security checks: every public table has RLS on, payment screenshots
--      bucket is private, at least one active super admin exists.
--   4. Shows a summary table at the end.
--
-- Safe to run more than once. Everything runs in one transaction: if any
-- check fails, nothing is changed.
--
-- Do NOT run setup.sql again on a database that already has data: its first
-- part (create type / create table) is not repeatable and will fail.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Database up to date? (columns added by the latest migrations)
-- ---------------------------------------------------------------------------
do $$
declare
  missing text := '';
  r record;
begin
  for r in
    select * from (values
      ('payment_submissions', 'manual_method',        '20261202000000_manual_payments.sql'),
      ('payment_submissions', 'receipt_no',           '20261201900000_cash_receipt_no.sql'),
      ('payment_submissions', 'is_cash',              '20261201800000_cash_payments.sql'),
      ('payment_submissions', 'is_late',              '20261201700000_late_payments.sql'),
      ('app_settings',        'payment_default',      '20261201600000_payment_default_3rd_to_2nd.sql'),
      ('app_settings',        'payment_periods',      '20261201400000_payment_periods.sql'),
      ('payway_transactions', 'last_checked_at',      '20261201300000_payway_last_checked.sql'),
      ('payway_transactions', 'client_ip',            '20261129400000_payway_rate_limit.sql')
    ) as t(tbl, col, migration)
  loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = r.tbl and column_name = r.col
    ) then
      missing := missing || E'\n  - ' || r.migration || ' (' || r.tbl || '.' || r.col || ')';
    end if;
  end loop;

  -- qr_image must be optional (20261202100000_drop_qr_image.sql)
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'payway_transactions'
      and column_name = 'qr_image' and is_nullable = 'NO'
  ) then
    missing := missing || E'\n  - 20261202100000_drop_qr_image.sql';
  end if;

  if not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'payment_schedule_history') then
    missing := missing || E'\n  - 20261201500000_payment_schedule_history.sql';
  end if;

  if missing <> '' then
    raise exception 'Database is not up to date. Run these migrations first (in filename order):%', missing;
  end if;
end;
$$;


-- ---------------------------------------------------------------------------
-- 2. Remove TEST data (never real payments)
-- ---------------------------------------------------------------------------
create temp table _golive_counts (item text primary key, n bigint) on commit drop;

-- Payments made by "Simulate payment" or by scripts/seed-unconfirmed-qrs.mjs
create temp table _test_payments on commit drop as
select id
from public.payment_submissions
where payway_tran_id like 'TEST%'
   or payway_apv = 'TEST'
   or admin_note like 'TEST PAYMENT%';

-- Their QRs, plus any QR whose tran_id starts with TEST
with del as (
  delete from public.payway_transactions
  where tran_id like 'TEST%'
     or submission_id in (select id from _test_payments)
  returning 1
)
insert into _golive_counts select 'Deleted test QRs', count(*) from del;

with del as (
  delete from public.payment_submissions
  where id in (select id from _test_payments)
  returning 1
)
insert into _golive_counts select 'Deleted test payments', count(*) from del;


-- ---------------------------------------------------------------------------
-- 3. Security checks and fixes
-- ---------------------------------------------------------------------------

-- 3a. Every table in "public" must have Row Level Security on.
do $$
declare
  t text;
begin
  for t in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  loop
    execute format('alter table public.%I enable row level security', t);
    raise notice 'RLS was OFF on public.% — turned it ON.', t;
  end loop;
end;
$$;

-- 3b. Payment screenshots stay private; the QR bucket is the only public one.
update storage.buckets set public = false where id = 'payment-slips' and public;

-- 3c. App settings row exists.
insert into public.app_settings (id) values (1) on conflict (id) do nothing;

-- 3d. At least one super admin.
do $$
begin
  if not exists (select 1 from public.admins where role = 'super_admin' and is_active) then
    raise warning 'No super admin yet. Run: cd admin && npm run create-admin -- <email> "<name>" ''<password>''';
  end if;
end;
$$;


-- ---------------------------------------------------------------------------
-- 4. Summary (shown in the SQL Editor results)
-- ---------------------------------------------------------------------------
insert into _golive_counts
select 'Tables in public WITHOUT RLS (must be 0)', count(*)
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

insert into _golive_counts
select 'Public storage buckets (must be 1: payment-qr)', count(*) from storage.buckets where public;

insert into _golive_counts select 'Admins', count(*) from public.admins;
insert into _golive_counts select 'Super admins', count(*) from public.admins where role = 'super_admin' and is_active;
insert into _golive_counts select 'Rooms', count(*) from public.rooms;
insert into _golive_counts select 'Residents', count(*) from public.dorm_residents;
insert into _golive_counts select 'Real payments', count(*) from public.payment_submissions;
insert into _golive_counts select 'Pending payments', count(*) from public.payment_submissions where status = 'pending';
insert into _golive_counts
select 'Monthly fee set (1 = yes)', count(*) from public.app_settings where monthly_fee_usd is not null;

select item as "Check", n as "Value" from _golive_counts order by item;

commit;
