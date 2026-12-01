#!/usr/bin/env node
/**
 * Remove all test data made by seed-unconfirmed-qrs.mjs: every PayWay QR whose tran_id starts
 * with "TEST", and the payments recorded for them. Real QRs and payments are not touched.
 *   npm run test-qrs:clear     (or: node --env-file=.env.local scripts/clear-unconfirmed-qrs.mjs)
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

// Payments first: a QR points at its payment.
const subs = await supabase.from("payment_submissions").delete().like("payway_tran_id", "TEST%").select("reference");
if (subs.error) throw new Error(subs.error.message);
const qrs = await supabase.from("payway_transactions").delete().like("tran_id", "TEST%").select("tran_id");
if (qrs.error) throw new Error(qrs.error.message);

console.log(`Deleted ${qrs.data.length} test QRs and ${subs.data.length} test payments.`);
