-- =============================================================================
-- Stop storing the QR picture. payway_transactions.qr_image held PayWay's PNG as
-- base64 text (~47 KB a row, ~98% of the table) but nothing ever read it: the
-- user app draws the QR from qr_string (/qr/[tranId]). The column stays, now
-- optional, so an older user app that still sends it keeps working; new QRs
-- leave it empty and the pictures already stored are cleared.
--
-- Run this after 20261202000000_manual_payments.sql. Safe to run more than once.
-- =============================================================================

alter table public.payway_transactions alter column qr_image drop not null;

update public.payway_transactions set qr_image = null where qr_image is not null;
