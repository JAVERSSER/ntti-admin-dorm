-- =============================================================================
-- Payment schedule history: every change made in Settings → Payment schedule is
-- kept here for good, also after a month's own dates are removed (the month then
-- follows the default again) or dropped from app_settings.payment_periods as old.
--
-- * action  'saved'          a month's own dates were added or changed
--           'removed'        a month's own dates were removed (back to the default)
--           'default_saved'  the default schedule was changed (rule = the new rule)
--           'default_reset'  the default schedule went back to the built-in one
--
-- Rows are only added, never changed or deleted (no update/delete policies).
-- Run this BEFORE deploying the admin version that writes it. Safe to run more than once.
-- =============================================================================

create table if not exists public.payment_schedule_history (
  id          bigint generated always as identity primary key,
  action      text not null check (action in ('saved', 'removed', 'default_saved', 'default_reset')),
  -- The month the dates pay for, YYYY-MM (null for the default schedule).
  month       text check (month is null or month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  opens       date,
  closes      date,
  note        text check (note is null or char_length(note) <= 300),
  -- For default_saved: { opensDay, opensIn, closesDay, closesIn }.
  rule        jsonb,
  admin_id    uuid references public.admins (id) on delete set null,
  created_at  timestamptz not null default now(),
  check (opens is null or closes is null or opens <= closes)
);
create index if not exists payment_schedule_history_created_idx on public.payment_schedule_history (created_at desc);
create index if not exists payment_schedule_history_month_idx on public.payment_schedule_history (month, created_at desc);

alter table public.payment_schedule_history enable row level security;
drop policy if exists payment_schedule_history_select on public.payment_schedule_history;
drop policy if exists payment_schedule_history_insert on public.payment_schedule_history;
create policy payment_schedule_history_select on public.payment_schedule_history for select to authenticated using (public.is_admin());
create policy payment_schedule_history_insert on public.payment_schedule_history for insert to authenticated with check (public.is_admin());

-- Keep what is already scheduled: copy today's months into the history once.
insert into public.payment_schedule_history (action, month, opens, closes, note)
select 'saved', p->>'month', (p->>'opens')::date, (p->>'closes')::date, nullif(p->>'note', '')
from public.app_settings s, jsonb_array_elements(s.payment_periods) p
where s.id = 1
  and not exists (select 1 from public.payment_schedule_history)
  and p->>'month' ~ '^\d{4}-(0[1-9]|1[0-2])$'
  and (p->>'opens') ~ '^\d{4}-\d{2}-\d{2}$'
  and (p->>'closes') ~ '^\d{4}-\d{2}-\d{2}$';
