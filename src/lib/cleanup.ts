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

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Is it safe to forget this QR? Only when we know its outcome: paid (already copied to
 * payment_submissions), refused by PayWay, or checked with PayWay at least a day after it
 * expired and still not paid. A QR nobody checked is kept, so a payment that reached the
 * bank is never lost: it stays on Payments → Unconfirmed QRs until someone checks it.
 */
export function qrSettled(q: { status: string; expires_at: string; last_checked_at: string | null }): boolean {
  if (q.status !== "pending") return true;
  return q.last_checked_at != null && Date.parse(q.last_checked_at) >= Date.parse(q.expires_at) + DAY_MS;
}

/**
 * Generated QRs older than a week: delete the settled ones (see qrSettled), and drop the
 * IP address of the ones kept, so IP addresses are still never kept longer than a week.
 */
async function cleanupQrs(supabase: ReturnType<typeof createServiceClient>): Promise<void> {
  const weekAgo = new Date(Date.now() - 7 * DAY_MS).toISOString();
  const old = await supabase
    .from("payway_transactions")
    .select("tran_id, status, expires_at, last_checked_at")
    .lt("created_at", weekAgo)
    .limit(2000);
  if (old.error) {
    // last_checked_at missing (migration not run yet): keep everything rather than risk losing a payment.
    console.error("[cleanup] payway_transactions", old.error.message);
    return;
  }
  const settled = old.data.filter(qrSettled).map((q) => q.tran_id as string);
  for (let i = 0; i < settled.length; i += 200) {
    const del = await supabase.from("payway_transactions").delete().in("tran_id", settled.slice(i, i + 200));
    if (del.error) console.error("[cleanup] payway_transactions delete", del.error.message);
  }
  const ip = await supabase.from("payway_transactions").update({ client_ip: null }).lt("created_at", weekAgo).not("client_ip", "is", null);
  if (ip.error) console.error("[cleanup] payway_transactions ip", ip.error.message);
}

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

    await cleanupQrs(supabase);
  } catch (err) {
    lastRun = 0; // try again on the next page view
    console.error("[cleanup] old payments", err);
    throw err;
  }
  return total;
}
