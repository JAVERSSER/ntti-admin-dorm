import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Ids of the residents chosen as room head on Setup → Rooms (empty until the room head migration is run). */
export async function roomHeadIds(supabase: SupabaseClient): Promise<Set<string>> {
  const { data, error } = await supabase.from("rooms").select("head_resident_id").not("head_resident_id", "is", null);
  if (error) return new Set();
  return new Set((data ?? []).map((r) => r.head_resident_id as string));
}
