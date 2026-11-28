import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Tables whose rows are put in order with ↑ / ↓ buttons (sort_order column). */
export type OrderedTable = "degrees" | "majors" | "grades";

/** Gap between positions, so the numbers stay readable in exports. */
const STEP = 10;

/** sort_order for a new row: after every row that is already there. */
export async function nextSortOrder(supabase: SupabaseClient, table: OrderedTable): Promise<number> {
  const { data, error } = await supabase.from(table).select("sort_order").order("sort_order", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0]?.sort_order ?? 0) + STEP;
}

/**
 * Swap a row with its neighbour above or below, then renumber the list 10, 20, 30…
 * so ties and gaps from older data are cleaned up. Only rows whose number changes are written.
 * Returns false when the row is already first (up) or last (down).
 */
export async function moveRow(supabase: SupabaseClient, table: OrderedTable, id: string, direction: "up" | "down"): Promise<boolean> {
  const { data, error } = await supabase.from(table).select("id, sort_order").order("sort_order").order("name");
  if (error) throw new Error(error.message);
  const rows = data as { id: string; sort_order: number }[];

  const from = rows.findIndex((r) => r.id === id);
  if (from === -1) throw new Error("Record not found.");
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= rows.length) return false;
  [rows[from], rows[to]] = [rows[to], rows[from]];

  const changes = rows
    .map((r, i) => ({ id: r.id, sort_order: (i + 1) * STEP, old: r.sort_order }))
    .filter((r) => r.sort_order !== r.old);
  for (const r of changes) {
    const { error: e } = await supabase.from(table).update({ sort_order: r.sort_order }).eq("id", r.id);
    if (e) throw new Error(e.message);
  }
  return true;
}
