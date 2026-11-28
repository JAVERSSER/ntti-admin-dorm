import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEGREES } from "./format";

/** Degree names in display order (all, or active only). Falls back to the built-in list before the migration runs. */
export async function degreeNames(supabase: SupabaseClient, activeOnly = false): Promise<string[]> {
  let query = supabase.from("degrees").select("name").order("sort_order").order("name");
  if (activeOnly) query = query.eq("is_active", true);
  const { data, error } = await query;
  if (error) return [...DEGREES];
  return data.map((d) => d.name as string);
}
