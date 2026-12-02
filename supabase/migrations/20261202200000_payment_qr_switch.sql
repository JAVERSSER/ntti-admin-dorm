-- =============================================================================
-- Payment QR on/off switch (Settings → Payment QR). While it is off, the resident
-- app makes no new payment QRs and shows "Payments are closed" with the closed
-- message, e.g. while PayWay or the admin cannot see payments. QRs already shown
-- are still checked and recorded when paid.
--
-- * app_settings.payment_qr_enabled   true = residents can make QRs (default)
--
-- Run this after 20261202100000_drop_qr_image.sql. Safe to run more than once.
-- =============================================================================

alter table public.app_settings
  add column if not exists payment_qr_enabled boolean not null default true;

notify pgrst, 'reload schema';
