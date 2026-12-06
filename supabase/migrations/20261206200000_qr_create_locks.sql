-- =============================================================================
-- One payment QR at a time per student and month.
--
-- On a slow connection a student may tap "Get payment QR" twice, or the phone
-- may send the request again. Both requests used to check "is there an open
-- QR?" before either had saved one, so two QRs (two PayWay transactions) were
-- made. The user app now claims this row before it asks PayWay for a QR and
-- deletes it once the QR is saved. A second request that finds the row waits
-- and is given the first request's QR.
--
-- key = lower(room) | sorted lower-case name words | YYYY-MM-01
-- A row older than a minute was left by a crashed request and is taken over.
--
-- Only the user app's server (service role) uses it. Safe to run more than once.
-- =============================================================================

create table if not exists public.qr_create_locks (
  key        text primary key check (char_length(key) between 1 and 300),
  created_at timestamptz not null default now()
);

alter table public.qr_create_locks enable row level security;
revoke all on public.qr_create_locks from anon, authenticated;

-- Tell the API about the new table right away.
notify pgrst, 'reload schema';
