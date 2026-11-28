import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { monthOptions } from "@/lib/format";

/** Run the cleanup at most once an hour per server instance. */
const INTERVAL_MS = 60 * 60 * 1000;
const BATCH = 500;
let lastRun = 0;

/**
 * Payment records are proof of who paid: keep them for years (accounting and
 * disputes), not just the months the admin pages show (KEPT_MONTHS).
 */
export const PAYMENT_RETENTION_MONTHS = 60;

/**
 * Auto clean: permanently delete payment submissions (and their screenshots in
 * the "payment-slips" bucket) paid for a month older than PAYMENT_RETENTION_MONTHS.
 * Each deletion is written to audit_logs by a database trigger.
 */
export async function cleanupOldPayments({ force = false } = {}): Promise<number> {
  if (!force && Date.now() - lastRun < INTERVAL_MS) return 0;
  lastRun = Date.now();
  let total = 0;

  const oldest = monthOptions(PAYMENT_RETENTION_MONTHS).at(-1)!.value; // oldest kept month, YYYY-MM
  const cutoff = `${oldest}-01`;
  const supabase = createServiceClient();

  try {
    for (;;) {
      const { data, error } = await supabase
        .from("payment_submissions")
        .select("id, slip_path")
        .lt("for_month", cutoff)
        .limit(BATCH);
      if (error) throw error;
      if (!data.length) break;

      // Screenshots first: if this fails, the rows stay and the next run retries.
      const paths = data.map((r) => r.slip_path as string).filter(Boolean);
      if (paths.length) {
        const removed = await supabase.storage.from("payment-slips").remove(paths);
        if (removed.error) throw removed.error;
      }
      const deleted = await supabase.from("payment_submissions").delete().in("id", data.map((r) => r.id as string));
      if (deleted.error) throw deleted.error;

      total += data.length;
      console.info(`[cleanup] deleted ${data.length} payments before ${oldest}`);
      if (data.length < BATCH) break;
    }

    // Generated QRs (paid ones are already copied to payment_submissions) are not needed after a week.
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const stale = await supabase.from("payway_transactions").delete().lt("created_at", weekAgo);
    if (stale.error) console.error("[cleanup] payway_transactions", stale.error.message);
  } catch (err) {
    lastRun = 0; // try again on the next page view
    console.error("[cleanup] old payments", err);
    throw err;
  }
  return total;
}
