-- =============================================================================
-- Never lose a paid QR: remember when an expired QR was last checked with ABA
-- PayWay. The cleanup only deletes a QR that was paid, refused by PayWay, or
-- checked at least one day after it expired and still not paid. Any other QR
-- stays on the admin "Unconfirmed QRs" page until someone checks it with ABA.
--
-- Run this BEFORE deploying the user and admin app versions that use it.
-- Safe to run more than once.
-- =============================================================================

alter table public.payway_transactions
  add column if not exists last_checked_at timestamptz;

-- The Unconfirmed QRs page lists expired, still-pending QRs, oldest expiry first.
create index if not exists payway_transactions_unconfirmed_idx
  on public.payway_transactions (expires_at) where status = 'pending';
