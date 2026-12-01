-- =============================================================================
-- Payment schedule: for each month, the day residents can start paying for it
-- and the last day they can pay for it (Phnom Penh dates), set in admin
-- Settings → Payment schedule. Example: December 2026 opens 25 Nov, closes 10 Dec.
--
-- * app_settings.payment_periods  JSON array of
--     { "month": "2026-12", "opens": "2026-11-25", "closes": "2026-12-10" }
--
-- A month with no entry keeps the built-in rule: payable during that month, and
-- in the first 3 days of the next month. Payment closed days still apply on top.
--
-- Safe to run more than once.
-- =============================================================================

alter table public.app_settings
  add column if not exists payment_periods jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_settings_payment_periods_array') then
    alter table public.app_settings
      add constraint app_settings_payment_periods_array
      check (jsonb_typeof(payment_periods) = 'array' and jsonb_array_length(payment_periods) <= 60);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Default schedule for months that are not scheduled one by one:
--   { "opensDay": 1, "opensIn": "same", "closesDay": 3, "closesIn": "next", "note": null }
-- opensIn: "previous" | "same" month; closesIn: "same" | "next" month. A day past
-- the end of a short month means its last day. Null = the built-in default
-- (open on the 1st of the month before, close on the last day of the month).
-- -----------------------------------------------------------------------------
alter table public.app_settings
  add column if not exists payment_default jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_settings_payment_default_object') then
    alter table public.app_settings
      add constraint app_settings_payment_default_object
      check (payment_default is null or jsonb_typeof(payment_default) = 'object');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Message shown to residents when a month's payment time has ended or payments
-- are closed, e.g. who to contact. Null = the built-in text
-- ("សូមទាក់ទងមកលោក គ្រូ 069297337").
-- -----------------------------------------------------------------------------
alter table public.app_settings
  add column if not exists payment_closed_message text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_settings_payment_closed_message_len') then
    alter table public.app_settings
      add constraint app_settings_payment_closed_message_len
      check (payment_closed_message is null or char_length(payment_closed_message) <= 300);
  end if;
end $$;
