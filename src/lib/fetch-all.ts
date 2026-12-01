/** Rows per request: Supabase's API returns at most 1000 rows per request by default. */
const PAGE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/**
 * Load every row of a query, 1000 at a time, up to `max` rows. `page(from, to)` must build
 * the query fresh each call, with a stable order, and end it with `.range(from, to)`.
 * Returns the same shape as a single Supabase query.
 */
export async function fetchAll<T>(page: (from: number, to: number) => Page<T>, max = 100_000): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; from < max; from += PAGE) {
    const { data, error } = await page(from, Math.min(from + PAGE, max) - 1);
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return { data: rows, error: null };
}
