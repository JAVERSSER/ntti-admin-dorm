-- =============================================================================
-- Rate limits for the payment form: who made each QR (IP address), so the user
-- app can limit how many QRs one visitor makes. Rows are deleted after 7 days
-- by the admin cleanup, so IP addresses are not kept longer than that.
--
-- Run this BEFORE deploying the user app version that writes client_ip.
-- Safe to run more than once.
-- =============================================================================

alter table public.payway_transactions
  add column if not exists client_ip text check (client_ip is null or char_length(client_ip) <= 64);

create index if not exists payway_transactions_ip_idx
  on public.payway_transactions (client_ip, created_at desc) where client_ip is not null;

-- "Already made a QR this month?" and the per-student limit look up by month and room.
create index if not exists payway_transactions_month_room_idx
  on public.payway_transactions (for_month, lower(room), created_at desc);

-- Rechecks look for pending and failed QRs of the last few days.
create index if not exists payway_transactions_status_idx
  on public.payway_transactions (status, created_at) where status in ('pending', 'failed');
