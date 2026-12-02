import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import { fetchAll as fetchPages } from "@/lib/fetch-all";

type Page<T> = PromiseLike<{ data: T[] | null; error: PostgrestError | null }>;

/**
 * Every row of a query, fetched 1000 at a time, for exports that must not miss rows.
 * `query` builds a fresh, fully ordered query each call (end the order with a unique column such
 * as id, so rows don't shift between pages); fetchAll adds the page range.
 * Pages after the first are fetched several at a time (see lib/fetch-all.ts).
 */
export function fetchAll<T>(
  query: () => { range(from: number, to: number): Page<T> },
  max = 100_000,
): Promise<{ data: T[]; error: PostgrestError | null }> {
  return fetchPages<T, PostgrestError>((from, to) => query().range(from, to), max);
}
