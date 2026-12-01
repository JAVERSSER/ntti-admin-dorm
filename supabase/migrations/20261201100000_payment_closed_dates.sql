-- =============================================================================
-- Payment closed days: dates (Phnom Penh time) on which residents cannot make a
-- payment QR, set in admin Settings. Example: the office stops payments on 2 Dec.
--
-- * app_settings.payment_closed_dates  the closed dates (YYYY-MM-DD)
-- * app_settings.payment_closed_note   optional reason shown to residents on those days
--
-- Safe to run more than once.
-- =============================================================================

alter table public.app_settings
  add column if not exists payment_closed_dates date[] not null default '{}',
  add column if not exists payment_closed_note  text
    check (payment_closed_note is null or char_length(payment_closed_note) <= 300);
