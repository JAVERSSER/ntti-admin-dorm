-- =============================================================================
-- Rooms: add a phone number for the room (optional), e.g. the room leader's.
-- Safe to run more than once.
-- =============================================================================

alter table public.rooms
  add column if not exists phone text check (phone is null or char_length(phone) <= 30);

notify pgrst, 'reload schema';
