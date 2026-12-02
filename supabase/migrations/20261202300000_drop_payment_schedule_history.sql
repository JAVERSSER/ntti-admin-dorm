-- =============================================================================
-- Remove the payment schedule history. The admin no longer shows or writes it
-- (Settings → Payment schedule → History was removed), so the table and every
-- row in it are deleted for good.
--
-- Deploy the admin version without History first, then run this.
-- Safe to run more than once.
-- =============================================================================

drop table if exists public.payment_schedule_history cascade;

notify pgrst, 'reload schema';
