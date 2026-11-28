import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";

/** Supabase returns at most this many rows per request (its default "max rows"). */
const PAGE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: PostgrestError | null }>;

/**
 * Every row of a query, fetched 1000 at a time, for exports that must not miss rows.
 * `query` builds a fresh, fully ordered query each call (end the order with a unique column such
 * as id, so rows don't shift between pages); fetchAll adds the page range.
 */
export async function fetchAll<T>(
  query: () => { range(from: number, to: number): Page<T> },
  max = 100_000,
): Promise<{ data: T[]; error: PostgrestError | null }> {
  const rows: T[] = [];
  for (let from = 0; from < max; from += PAGE) {
    const { data, error } = await query().range(from, from + PAGE - 1);
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return { data: rows, error: null };
}
