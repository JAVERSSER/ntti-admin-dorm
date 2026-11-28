-- =============================================================================
-- DormPay — TEST payments, for trying the Payments and Residents pages.
-- NOT real money. Every row's reference starts with TEST, and PayWay ids start
-- with TEST, so test-payments-remove.sql can delete exactly these rows.
--
-- Run in the Supabase SQL editor AFTER the migrations and seed.sql.
-- Names come from dorm_residents, so the Residents page matches them.
-- Safe to run twice: it removes the old TEST rows first.
--
-- What you get (this month = current month in Asia/Phnom_Penh):
--   residents 1–6    approved, paid with ABA KHQR, full monthly fee   → "Paid"
--   resident  7      approved, paid only half the fee                 → "Paid", shows "$… due"
--   residents 8–9    pending screenshot upload                        → "Waiting review"
--   residents 10–11  rejected (wrong amount / blurry screenshot)      → "Rejected", Delete button
--   1 rejected       duplicate of resident 1's payment                → Delete button
--   1 rejected       "Test Student", matches nobody                   → "did not match any resident"
--   last month       residents 1–4 approved                           → pick last month in the month list
-- =============================================================================

begin;

delete from public.payment_submissions where reference like 'TEST%';

with
fee as (
  select coalesce((select monthly_fee_usd from public.app_settings where id = 1), 10.00)::numeric(10, 2) as usd
),
months as (
  select date_trunc('month', now() at time zone 'Asia/Phnom_Penh')::date as this_month,
         (date_trunc('month', now() at time zone 'Asia/Phnom_Penh') - interval '1 month')::date as last_month
),
r as (
  select room, full_name, coalesce(grade, 'Year 1') as grade, coalesce(institution, 'ITI') as institution,
         row_number() over (order by room, full_name) as n
  from public.dorm_residents
  where is_active
)
insert into public.payment_submissions
  (reference, room, student_name, grade, institution, slip_path, for_month, status, admin_note,
   amount, currency, payway_tran_id, payway_apv, paid_at, reviewed_at, created_at)
-- This month: paid in full with ABA KHQR (PayWay confirms these, so no screenshot).
select 'TEST' || lpad(n::text, 4, '0'), room, full_name, grade, institution, null, m.this_month, 'approved', null,
       f.usd, 'USD', 'TEST' || lpad(n::text, 6, '0'), lpad((100000 + n * 7919 % 900000)::text, 6, '0'),
       now() - (n || ' hours')::interval, now() - (n || ' hours')::interval, now() - (n || ' hours')::interval
from r, fee f, months m where n between 1 and 6
union all
-- This month: paid only half.
select 'TEST' || lpad(n::text, 4, '0'), room, full_name, grade, institution, null, m.this_month, 'approved', null,
       round(f.usd / 2, 2), 'USD', 'TEST' || lpad(n::text, 6, '0'), lpad((100000 + n * 7919 % 900000)::text, 6, '0'),
       now() - interval '20 hours', now() - interval '20 hours', now() - interval '20 hours'
from r, fee f, months m where n = 7
union all
-- This month: screenshot uploads waiting for review (the image files do not exist, so the card shows "no image").
select 'TEST' || lpad(n::text, 4, '0'), room, full_name, grade, institution, 'test/TEST' || n || '.png', m.this_month, 'pending', null,
       null, null, null, null, null, null, now() - interval '3 hours'
from r, months m where n between 8 and 9
union all
-- This month: rejected, so you can try the Delete button.
select 'TEST' || lpad(n::text, 4, '0'), room, full_name, grade, institution, 'test/TEST' || n || '.png', m.this_month, 'rejected',
       case when n = 10 then 'Wrong amount on the screenshot.' else 'Screenshot is blurry, cannot read the reference.' end,
       null, null, null, null, null, now() - interval '1 hour', now() - interval '2 days'
from r, months m where n between 10 and 11
union all
-- This month: rejected duplicate of resident 1's payment.
select 'TEST9001', room, full_name, grade, institution, 'test/TEST9001.png', m.this_month, 'rejected', 'Duplicate: already paid with ABA KHQR.',
       null, null, null, null, null, now() - interval '30 minutes', now() - interval '50 minutes'
from r, months m where n = 1
union all
-- This month: rejected, name matches no resident.
select 'TEST9002', '999', 'Test Student', 'Year 1', 'ITI', 'test/TEST9002.png', m.this_month, 'rejected', 'Test upload.',
       null, null, null, null, null, now() - interval '10 minutes', now() - interval '15 minutes'
from months m
union all
-- Last month: residents 1–4 paid.
select 'TEST' || lpad((100 + n)::text, 4, '0'), room, full_name, grade, institution, null, m.last_month, 'approved', null,
       f.usd, 'USD', 'TEST' || lpad((100 + n)::text, 6, '0'), lpad((200000 + n * 7919 % 700000)::text, 6, '0'),
       m.last_month + interval '4 days' + (n || ' hours')::interval, m.last_month + interval '4 days' + (n || ' hours')::interval,
       m.last_month + interval '4 days' + (n || ' hours')::interval
from r, fee f, months m where n between 1 and 4;

commit;

select status, for_month, count(*) as payments, sum(amount) as usd
from public.payment_submissions where reference like 'TEST%'
group by status, for_month order by for_month desc, status;
