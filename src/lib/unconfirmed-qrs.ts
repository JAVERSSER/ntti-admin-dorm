import "server-only";
import { createClient } from "@/lib/supabase/server";
import { qrSettled } from "@/lib/cleanup";

export type Qr = {
  tran_id: string;
  room: string;
  student_name: string;
  for_month: string;
  amount: number | string;
  currency: string;
  status: string;
  expires_at: string;
  last_checked_at: string | null;
  created_at: string;
};

/** Expired QRs still "pending": the student may have paid while nobody confirmed it. */
export async function unconfirmedQrs() {
  const supabase = await createClient();
  // 2 minutes after expiry: a QR paid in its last seconds may still be confirming.
  const before = new Date(Date.now() - 2 * 60_000).toISOString();
  const res = await supabase
    .from("payway_transactions")
    .select("tran_id, room, student_name, for_month, amount, currency, status, expires_at, last_checked_at, created_at")
    .eq("status", "pending")
    .lt("expires_at", before)
    .order("expires_at", { ascending: false })
    .limit(1000);
  const rows = (res.data ?? []) as Qr[];
  return { error: res.error, rows, needsCheck: rows.filter((q) => !qrSettled(q)) };
}
