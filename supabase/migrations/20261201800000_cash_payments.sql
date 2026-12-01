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
