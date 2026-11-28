-- =============================================================================
-- Payment records are money records: log every insert, update and delete
-- (before, only updates were logged), so a removed payment always leaves a
-- copy of itself in audit_logs.
--
-- Safe to run more than once.
-- =============================================================================

drop trigger if exists audit_payment_submissions on public.payment_submissions;
create trigger audit_payment_submissions after insert or update or delete on public.payment_submissions
  for each row execute function public.audit_row_change();
