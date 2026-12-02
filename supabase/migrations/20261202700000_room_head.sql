-- =============================================================================
-- Rooms: choose one resident as the room head (optional).
-- * rooms.head_resident_id  the dorm_residents row; cleared if that resident is deleted
-- Safe to run more than once.
-- =============================================================================

alter table public.rooms
  add column if not exists head_resident_id uuid references public.dorm_residents(id) on delete set null;

notify pgrst, 'reload schema';
