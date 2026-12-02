-- =============================================================================
-- Fix one transaction (ABA PayWay KHQR payment) by hand.
-- Run in Supabase → SQL Editor. Run ONE section at a time (select it, then Run).
--
--   1. Look it up                        (always do this first)
--   2. Student paid, but no payment shows (QR stuck 'pending' / 'failed' / expired)
--   3. Wrong details on a payment         (name, room, grade, institution, month)
--   4. Wrong amount: approve or reject    (payment waiting for the office)
--   5. Duplicate payment: remove one
--
-- In each section change only the values in the "params" lines.
-- Every change to payment_submissions is written to audit_logs (actor = 'system').
-- Each section runs in one transaction: if any check fails, nothing is changed.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. LOOK IT UP: by tran_id, or by student + month
-- -----------------------------------------------------------------------------
-- 1a. By the PayWay tran_id (shown in ABA Merchant / PayWay portal)
select t.tran_id, t.status as qr_status, t.student_name, t.room, t.for_month,
       t.amount, t.currency, t.created_at, t.expires_at, t.submission_id,
       s.reference, s.status as payment_status, s.amount as paid_amount, s.admin_note
from public.payway_transactions t
left join public.payment_submissions s on s.id = t.submission_id or s.payway_tran_id = t.tran_id
where t.tran_id = 'PUT_TRAN_ID_HERE';

-- 1b. Everything of one student for one month
select 'qr' as kind, t.tran_id as id, t.status, t.student_name, t.room, t.for_month, t.amount, t.created_at
from public.payway_transactions t
where t.room ilike 'A101' and t.student_name ilike '%Dara%' and t.for_month = '2026-12-01'
union all
select 'payment', s.reference, s.status, s.student_name, s.room, s.for_month, s.amount, s.created_at
from public.payment_submissions s
where s.room ilike 'A101' and s.student_name ilike '%Dara%' and s.for_month = '2026-12-01'
order by created_at;


-- -----------------------------------------------------------------------------
-- 2. STUDENT PAID, BUT NO PAYMENT WAS RECORDED
-- Only after you have CHECKED in the ABA Merchant app / PayWay portal that this
-- tran_id was really paid, and the amount. Creates the approved payment and
-- marks the QR paid (the same thing the app does when PayWay confirms).
-- -----------------------------------------------------------------------------
begin;

do $$
declare
  -- params ----------------------------------------------------------------
  p_tran_id  text    := 'PUT_TRAN_ID_HERE';
  p_apv      text    := null;          -- APV / approval code from ABA, or null
  p_paid_at  timestamptz := now();     -- when the student paid, e.g. '2026-12-01 14:30+07'
  p_amount   numeric := null;          -- amount ABA received; null = the QR's amount
  ---------------------------------------------------------------------------
  v_tx  public.payway_transactions%rowtype;
  v_id  uuid;
  v_ok  boolean;
begin
  select * into v_tx from public.payway_transactions where tran_id = p_tran_id for update;
  if not found then raise exception 'No QR with tran_id %', p_tran_id; end if;

  if exists (select 1 from public.payment_submissions where payway_tran_id = p_tran_id) then
    raise exception 'tran_id % already has a payment: nothing to do (see section 1)', p_tran_id;
  end if;

  p_amount := coalesce(p_amount, v_tx.amount);
  v_ok := abs(p_amount - v_tx.amount) <= 0.001;

  insert into public.payment_submissions
    (room, student_name, grade, institution, for_month, slip_path, status, reviewed_at,
     admin_note, amount, currency, payway_tran_id, payway_apv, paid_at)
  values
    (v_tx.room, v_tx.student_name, v_tx.grade, v_tx.institution, v_tx.for_month, null,
     case when v_ok then 'approved' else 'pending' end,
     case when v_ok then now() end,
     case when v_ok
       then format('Paid with ABA PayWay KHQR · %s %s%s · fixed by hand', to_char(v_tx.amount, 'FM999990.00'), v_tx.currency,
                   coalesce(' · APV ' || p_apv, ''))
       else format('CHECK AMOUNT: PayWay received %s %s, the fee was %s %s%s. Approve, or refund and reject.',
                   to_char(p_amount, 'FM999990.00'), v_tx.currency, to_char(v_tx.amount, 'FM999990.00'), v_tx.currency,
                   coalesce(' · APV ' || p_apv, ''))
     end,
     p_amount, v_tx.currency, p_tran_id, p_apv, p_paid_at)
  returning id into v_id;

  update public.payway_transactions set status = 'paid', submission_id = v_id where tran_id = p_tran_id;
  raise notice 'Recorded payment % for tran_id %', v_id, p_tran_id;
end $$;

-- Check the result, then COMMIT (keep) or ROLLBACK (undo).
select reference, status, student_name, room, for_month, amount, admin_note
from public.payment_submissions where payway_tran_id = 'PUT_TRAN_ID_HERE';

commit;   -- or: rollback;


-- -----------------------------------------------------------------------------
-- 3. WRONG DETAILS ON A PAYMENT (typo in name, wrong room / month …)
-- Find the reference (8 letters, on the receipt) with section 1.
-- Leave a value null to keep it as it is.
-- -----------------------------------------------------------------------------
begin;

do $$
declare
  -- params ----------------------------------------------------------------
  p_reference    text := 'ABCD1234';
  p_student_name text := null;          -- e.g. 'Sok Dara'
  p_room         text := null;          -- e.g. 'A101'
  p_grade        text := null;
  p_institution  text := null;
  p_for_month    date := null;          -- first day of the month, e.g. '2026-12-01'
  p_note         text := 'Details corrected by hand';
  ---------------------------------------------------------------------------
  v_s public.payment_submissions%rowtype;
begin
  select * into v_s from public.payment_submissions where reference = upper(p_reference) for update;
  if not found then raise exception 'No payment with reference %', p_reference; end if;
  if p_for_month is not null and extract(day from p_for_month) <> 1 then
    raise exception 'for_month must be the 1st day of the month';
  end if;

  update public.payment_submissions set
    student_name = coalesce(trim(p_student_name), student_name),
    room         = coalesce(trim(p_room), room),
    grade        = coalesce(trim(p_grade), grade),
    institution  = coalesce(trim(p_institution), institution),
    for_month    = coalesce(p_for_month, for_month),
    admin_note   = left(concat_ws(' · ', admin_note, p_note), 500)
  where id = v_s.id;

  -- Keep the QR row in step, so the student's page shows the same details.
  if v_s.payway_tran_id is not null then
    update public.payway_transactions set
      student_name = coalesce(trim(p_student_name), student_name),
      room         = coalesce(trim(p_room), room),
      grade        = coalesce(trim(p_grade), grade),
      institution  = coalesce(trim(p_institution), institution),
      for_month    = coalesce(p_for_month, for_month)
    where tran_id = v_s.payway_tran_id;
  end if;
end $$;

select reference, status, student_name, room, grade, institution, for_month, admin_note
from public.payment_submissions where reference = 'ABCD1234';

commit;   -- or: rollback;


-- -----------------------------------------------------------------------------
-- 4. WRONG AMOUNT: approve or reject a payment waiting for the office
-- (You can also do this in the admin app: Payments → the payment → Approve/Reject.)
-- -----------------------------------------------------------------------------
begin;

update public.payment_submissions
set status      = 'approved',                       -- or 'rejected' (then refund the student)
    reviewed_at = now(),
    admin_note  = left(concat_ws(' · ', admin_note, 'Amount checked by hand'), 500)
where reference = 'ABCD1234'
  and status = 'pending'
returning reference, status, student_name, amount, admin_note;   -- 0 rows = wrong reference or not pending

commit;   -- or: rollback;


-- -----------------------------------------------------------------------------
-- 5. DUPLICATE: the same student has two payments for the same month
-- Lists them; then reject the extra one (keeps the record, refund the student).
-- -----------------------------------------------------------------------------
select s.for_month, lower(s.room) as room, lower(s.student_name) as student,
       array_agg(s.reference order by s.created_at) as references, count(*)
from public.payment_submissions s
where s.status = 'approved'
group by 1, 2, 3
having count(*) > 1
order by 1 desc;

begin;

update public.payment_submissions
set status = 'rejected', reviewed_at = now(),
    admin_note = left(concat_ws(' · ', admin_note, 'Duplicate payment: refund the student'), 500)
where reference = 'EXTRA123'          -- the one to drop
returning reference, status, student_name, for_month;

commit;   -- or: rollback;
