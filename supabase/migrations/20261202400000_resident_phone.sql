-- =============================================================================
-- Residents: add the student's phone number (optional).
-- Safe to run more than once.
-- =============================================================================

alter table public.dorm_residents
  add column if not exists phone text check (phone is null or char_length(phone) <= 30);

notify pgrst, 'reload schema';
