-- =============================================================================
-- DormPay: find and fix common DATABASE problems.
-- For problems with ONE payment, use fix-transaction.sql instead.
--
-- How to use (Supabase -> SQL Editor):
--   1. Back up first (section 0).
--   2. Select the CHECK lines of one section and click Run. They only read data.
--   3. If the check shows the problem, change the sample values, select the lines
--      BETWEEN /* and */ (not the /* */ marks) and click Run.
--   4. Run the CHECK again.
-- Running the whole file by mistake changes nothing: every fix is in a comment.
-- =============================================================================


-- 0. BACK UP THE IMPORTANT TABLES
-- CHECK: which backups exist?
select table_name from information_schema.tables where table_schema = 'backup' order by 1;
-- FIX: copies go to a private "backup" schema. Change the date for each new backup.
/*
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;
create table backup.payments_2026_12_07  as select * from public.payment_submissions;
create table backup.residents_2026_12_07 as select * from public.dorm_residents;
create table backup.qrs_2026_12_07       as select * from public.payway_transactions;
create table backup.expenses_2026_12_07  as select * from public.dorm_expenses;
*/


-- 1. "RELATION / COLUMN DOES NOT EXIST": a migration was not run
-- CHECK: each row is something missing, and the file in migrations/ to run. No rows = all good.
select v.missing, v.run_this_file
from (values
  ('app_settings.payment_qr_enabled',     '20261202200000_payment_qr_switch.sql'),
  ('dorm_expenses.payee_name',            '20261202400000_expense_payee.sql'),
  ('dorm_residents.phone',                '20261202400000_resident_phone.sql'),
  ('rooms.phone',                         '20261202500000_room_phone.sql'),
  ('rooms.head_resident_id',              '20261202700000_room_head.sql'),
  ('recurring_expenses.id',               '20261203100000_recurring_expenses.sql'),
  ('qr_create_locks.key',                 '20261206200000_qr_create_locks.sql'),
  ('payment_submissions.manual_method',   '20261202000000_manual_payments.sql'),
  ('payway_transactions.last_checked_at', '20261201300000_payway_last_checked.sql')
) as v(missing, run_this_file)
where not exists (
  select 1 from information_schema.columns c
  where c.table_schema = 'public' and c.table_name || '.' || c.column_name = v.missing
)
union all
select 'function keepalive()', '20261206100000_keepalive_rpc.sql'
where to_regprocedure('public.keepalive()') is null;


-- 2. "COULD NOT FIND THE TABLE / COLUMN IN THE SCHEMA CACHE"
-- The table exists, but the Supabase API has not noticed it yet.
-- FIX: safe to run at any time.
/*
notify pgrst, 'reload schema';
*/


-- 3. "PERMISSION DENIED FOR TABLE ..."
-- CHECK: every row should say true. (service_role = student app, authenticated = admins)
select t.tablename,
       has_table_privilege('service_role',  format('public.%I', t.tablename), 'select') as student_app_can_read,
       has_table_privilege('authenticated', format('public.%I', t.tablename), 'select') as admins_can_read
from pg_tables t
where t.schemaname = 'public'
  and t.tablename not in ('qr_create_locks', 'cash_receipt_counters', 'manual_receipt_counters')
order by 1;
-- FIX: gives back the normal rights. Visitors (anon) still get nothing, and RLS still applies.
/*
grant usage on schema public to authenticated, service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant select on public.audit_logs, public.payway_transactions to authenticated;
grant select, insert, update, delete on
  public.admins, public.app_settings, public.rooms, public.institutions, public.grades,
  public.degrees, public.majors, public.dorm_residents, public.payment_submissions,
  public.dorm_expenses, public.recurring_expenses, public.late_payment_allowances
to authenticated;
*/


-- 4. A TABLE IS NOT PROTECTED (Supabase warns "RLS disabled")
-- CHECK: no rows = all tables are protected.
select tablename from pg_tables where schemaname = 'public' and not rowsecurity;
-- FIX: turns protection on for every table in the list.
/*
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' and not rowsecurity loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;
*/


-- 5. AN ADMIN CANNOT SIGN IN
-- CHECK: is there a login, and is it an active admin?
select u.email as login, a.username, a.role, a.is_active
from auth.users u left join public.admins a on a.id = u.id
order by u.email;
-- FIX A: is_active is false -> switch the account on again.
/*
update public.admins set is_active = true where email = 'admin@example.com';
*/
-- FIX B: username is empty -> the login exists but is not an admin yet. Only for people you trust.
/*
insert into public.admins (id, email, username, full_name, role)
select id, email, 'office', 'Dormitory Office', 'super_admin'
from auth.users where email = 'admin@example.com';
*/
-- Forgot the password? Use scripts/reset-password.mjs, not SQL.


-- 6. STUDENTS SEE "PAYMENTS ARE CLOSED" OR "THE FEE IS NOT SET"
-- CHECK: one row, with a fee, and payment_qr_enabled = true.
select id, monthly_fee_usd, payment_qr_enabled, payment_default, payment_periods from public.app_settings;
-- FIX: use your real fee. The schedule becomes the calendar month (1st to last day).
/*
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
update public.app_settings
set monthly_fee_usd    = 15.00,
    payment_qr_enabled = true,
    payment_default    = '{"opensDay":1,"opensIn":"same","closesDay":31,"closesIn":"same","note":null}',
    payment_periods    = '[]'
where id = 1;
*/


-- 7. "YOUR PAYMENT QR IS STILL BEING CREATED" DOES NOT GO AWAY
-- CHECK: locks normally last a few seconds.
select * from public.qr_create_locks order by created_at;
-- FIX: removes only old locks.
/*
delete from public.qr_create_locks where created_at < now() - interval '2 minutes';
*/


-- 8. A STUDENT PAID, BUT STILL SHOWS AS UNPAID
-- CHECK A: QRs with no payment. First try Payments -> Unconfirmed QRs -> Check with ABA.
select tran_id, student_name, room, for_month, amount, status, expires_at
from public.payway_transactions
where status <> 'paid' and expires_at < now()
order by created_at desc limit 50;
-- If ABA shows it was paid but the button does not find it: fix-transaction.sql, section 2.

-- CHECK B: approved payments whose name or room is not in the residents list.
select p.reference, p.student_name, p.room, p.for_month
from public.payment_submissions p
where p.status = 'approved'
  and not exists (
    select 1 from public.dorm_residents r
    where lower(trim(r.room)) = lower(trim(p.room))
      and lower(trim(r.full_name)) = lower(trim(p.student_name))
  )
order by p.for_month desc, p.room;
-- Fix the spelling with fix-transaction.sql, section 3.


-- 9. EXTRA SPACES IN RESIDENT NAMES OR ROOMS
-- CHECK: names that look the same but have extra spaces.
select id, room, full_name from public.dorm_residents
where full_name <> regexp_replace(trim(full_name), '\s+', ' ', 'g') or room <> trim(room);
-- FIX: an error about "duplicate key" means the clean name already exists. Delete the extra resident first.
/*
update public.dorm_residents
set full_name = regexp_replace(trim(full_name), '\s+', ' ', 'g'), room = trim(room)
where full_name <> regexp_replace(trim(full_name), '\s+', ' ', 'g') or room <> trim(room);
*/


-- 10. A RESIDENT'S ROOM IS NOT IN THE ROOM LIST (the student cannot choose it)
-- CHECK: rooms that are missing or hidden.
select distinct r.room from public.dorm_residents r
where r.is_active
  and not exists (select 1 from public.rooms m where lower(m.name) = lower(trim(r.room)) and m.is_active);
-- FIX: adds missing rooms. Hidden rooms: use Show on the Rooms tab.
/*
insert into public.rooms (name)
select min(trim(r.room)) from public.dorm_residents r
where r.is_active and not exists (select 1 from public.rooms m where lower(m.name) = lower(trim(r.room)))
group by lower(trim(r.room));
*/


-- 11. THE DATABASE IS GETTING FULL
-- CHECK: total size, then the biggest tables. The free plan allows about 500 MB.
select 'whole database' as name, pg_size_pretty(pg_database_size(current_database())) as size
union all
(select relname::text, pg_size_pretty(pg_total_relation_size(relid))
 from pg_statio_user_tables where schemaname in ('public', 'backup')
 order by pg_total_relation_size(relid) desc limit 8);
-- FIX: deletes change history older than 1 year. Export it first if you need it.
/*
select public.purge_audit_logs(interval '1 year');
*/


-- 12. "CANNOT EXECUTE ... IN A READ-ONLY TRANSACTION"
-- CHECK: "on" means Supabase locked the database, usually because it is full.
show default_transaction_read_only;
-- FIX: allows changes for this run only, so you can free space. Run these lines together.
/*
set session characteristics as transaction read write;
select public.purge_audit_logs(interval '90 days');
*/
-- Then run this line alone:  vacuum public.audit_logs;
-- If it is still full, upgrade the Supabase plan.
