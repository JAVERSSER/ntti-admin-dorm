import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Tables whose rows are kept in order by their sort_order column. */
export type OrderedTable = "degrees" | "majors" | "grades";

/** Gap between positions, so the numbers stay readable in exports. */
const STEP = 10;

/** sort_order for a new row: after every row that is already there. */
export async function nextSortOrder(supabase: SupabaseClient, table: OrderedTable): Promise<number> {
  const { data, error } = await supabase.from(table).select("sort_order").order("sort_order", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0]?.sort_order ?? 0) + STEP;
}

