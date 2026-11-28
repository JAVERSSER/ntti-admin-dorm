import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Major names in display order (all, or active only). Empty before the migration runs. */
export async function majorNames(supabase: SupabaseClient, activeOnly = false): Promise<string[]> {
  let query = supabase.from("majors").select("name").order("sort_order").order("name");
  if (activeOnly) query = query.eq("is_active", true);
  const { data, error } = await query;
  if (error) return [];
  return data.map((d) => d.name as string);
}
