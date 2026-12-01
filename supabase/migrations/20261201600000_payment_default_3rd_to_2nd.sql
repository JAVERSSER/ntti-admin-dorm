-- =============================================================================
-- Default payment schedule: each month opens on the 3rd and closes on the 2nd of the
-- next month (November is 3 Nov – 2 Dec; the 3rd starts the new payment month).
-- Replaces the saved default; the message residents see (note) is kept.
-- Can also be set in admin Settings → Default schedule. Safe to run more than once.
-- =============================================================================

update public.app_settings
set payment_default = jsonb_build_object(
  'opensDay', 3, 'opensIn', 'same', 'closesDay', 2, 'closesIn', 'next',
  'note', payment_default->'note'
)
where id = 1;

-- Keep a record in the schedule history when it exists.
do $$
begin
  if to_regclass('public.payment_schedule_history') is not null then
    insert into public.payment_schedule_history (action, rule)
    values ('default_saved', '{"opensDay": 3, "opensIn": "same", "closesDay": 2, "closesIn": "next"}'::jsonb);
  end if;
end $$;
