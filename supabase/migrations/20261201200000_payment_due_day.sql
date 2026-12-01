-- =============================================================================
-- Payment due day: the day of the month by which residents should have paid,
-- set in admin Settings. After that day, residents who still have not paid
-- (no payment, or their payment was rejected) show as "Overdue" on the
-- Residents page. Null = no due day, so nobody is shown as overdue.
--
-- Safe to run more than once.
-- =============================================================================

alter table public.app_settings
  add column if not exists payment_due_day smallint
    check (payment_due_day is null or payment_due_day between 1 and 28);
