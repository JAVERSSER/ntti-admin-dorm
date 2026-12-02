-- =============================================================================
-- Expenses: who was paid. Optional name of the person (e.g. "Sok Dara"),
-- shown on the Expenses page and in the exports.
--
-- Run this before deploying the admin version that saves them.
-- Safe to run more than once.
-- =============================================================================

alter table public.dorm_expenses
  add column if not exists payee_name text check (payee_name is null or char_length(payee_name) <= 120);
-- A role column was tried and dropped: remove it where it was already added.
alter table public.dorm_expenses drop column if exists payee_role;

notify pgrst, 'reload schema';
