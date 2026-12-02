-- =============================================================================
-- Expenses: categories can be typed by hand. The category used to be one of six
-- fixed keys (security, cleaning, utilities, repair, equipment, other); now it
-- can also be any name the admin types (e.g. "Internet"), up to 60 letters.
-- The six keys keep working as before.
--
-- Run this before deploying the admin version that lets you type a category.
-- Safe to run more than once.
-- =============================================================================

alter table public.dorm_expenses drop constraint if exists dorm_expenses_category_check;
alter table public.dorm_expenses drop constraint if exists dorm_expenses_category_length;
alter table public.dorm_expenses
  add constraint dorm_expenses_category_length check (char_length(trim(category)) between 1 and 60);

notify pgrst, 'reload schema';
