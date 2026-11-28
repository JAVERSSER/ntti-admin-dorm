-- =============================================================================
-- Let admins delete REJECTED payments (test uploads, spam, duplicates), and
-- their screenshots. Approved and pending payments can never be deleted from
-- the admin app. Each delete is still copied to audit_logs by the
-- audit_payment_submissions trigger (with the reason, saved in admin_note first).
--
-- Safe to run more than once.
-- =============================================================================

grant delete on public.payment_submissions to authenticated;

drop policy if exists payment_submissions_delete on public.payment_submissions;
create policy payment_submissions_delete on public.payment_submissions for delete to authenticated
  using (public.is_admin() and status = 'rejected');

drop policy if exists "admins delete payment slips" on storage.objects;
create policy "admins delete payment slips" on storage.objects for delete to authenticated
  using (bucket_id = 'payment-slips' and public.is_admin());
