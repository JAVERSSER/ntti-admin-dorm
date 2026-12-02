/** Rows per request: Supabase's API returns at most 1000 rows per request by default. */
const PAGE = 1000;
/** After a full first page, this many pages are asked for at once (instead of one after another). */
const PARALLEL = 4;

/**
 * Load every row of a query, 1000 at a time, up to `max` rows. `page(from, to)` must build
 * the query fresh each call, with a stable order, and end it with `.range(from, to)`.
 * Returns the same shape as a single Supabase query.
 *
 * The first page is asked for alone (most lists fit in it). When it is full, the next pages are
 * asked for PARALLEL at a time, so 15 000 rows take 5 round trips instead of 15. Pages after the
 * first short (or failed) one are ignored, so the result is the same as reading them in order.
 */
export async function fetchAll<T, E extends { message: string } = { message: string }>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: E | null }>,
  max = 100_000,
): Promise<{ data: T[]; error: E | null }> {
  const rows: T[] = [];
  let from = 0;
  let batch = 1;
  while (from < max) {
    const starts: number[] = [];
    for (let i = 0; i < batch && from + i * PAGE < max; i++) starts.push(from + i * PAGE);
    const results = await Promise.all(starts.map((s) => page(s, Math.min(s + PAGE, max) - 1)));
    for (const { data, error } of results) {
      if (error) return { data: rows, error };
      rows.push(...(data ?? []));
      if (!data || data.length < PAGE) return { data: rows, error: null };
    }
    from += starts.length * PAGE;
    batch = PARALLEL;
  }
  return { data: rows, error: null };
}
