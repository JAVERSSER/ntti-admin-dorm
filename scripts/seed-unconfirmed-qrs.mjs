#!/usr/bin/env node
/**
 * Test data for every payment scenario: fake PayWay QRs (tran_id starts with "TEST") and the
 * payments recorded for them. No money is involved and PayWay is never called.
 *   npm run test-qrs:seed                    (this month, Phnom Penh time)
 *   npm run test-qrs:seed -- --month 2027-01 (a month that is open in Settings → Payment schedule)
 *   npm run test-qrs:verify                  (automatic checks, scripts/verify-unconfirmed-qrs.mjs)
 *   npm run test-qrs:clear                   (remove all of it, scripts/clear-unconfirmed-qrs.mjs)
 *
 * The output lists every scenario, where it shows and what to try in the student app.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const stamp = String(now).slice(-6); // keeps ids unique between runs (max 20 chars, A-Z0-9)

// Month: --month YYYY-MM, else this month in Phnom Penh.
const mArg = process.argv.indexOf("--month");
const ym = mArg !== -1 ? process.argv[mArg + 1] : new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Phnom_Penh" }).format(new Date()).slice(0, 7);
if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym ?? "")) throw new Error("--month must look like 2027-01");
const month = `${ym}-01`;

// Real room, grade, school and fee, so the student app accepts the same details.
const [room, grade, inst, settings] = await Promise.all([
  supabase.from("rooms").select("name").eq("is_active", true).order("name").limit(1).maybeSingle(),
  supabase.from("grades").select("name").eq("is_active", true).order("sort_order").limit(1).maybeSingle(),
  supabase.from("institutions").select("code").eq("is_active", true).order("code").limit(1).maybeSingle(),
  supabase.from("app_settings").select("monthly_fee_usd").eq("id", 1).maybeSingle(),
]);
for (const r of [room, grade, inst, settings]) if (r.error) throw new Error(r.error.message);
if (!room.data || !inst.data) throw new Error("Add at least one active room and school first.");
const ROOM = room.data.name, GRADE = grade.data?.name ?? "Year 1", INST = inst.data.code;
const setFee = Number(settings.data?.monthly_fee_usd);
const FEE = Number.isFinite(setFee) && setFee > 0 ? setFee : 45;

const qr = (suffix, name, expiresAgo, extra = {}) => ({
  tran_id: `TEST${stamp}${suffix}`,
  room: ROOM,
  student_name: name,
  grade: GRADE,
  institution: INST,
  for_month: month,
  amount: FEE,
  currency: "USD",
  qr_string: `TEST-QR-${stamp}${suffix}`,
  qr_image: "data:image/png;base64,",
  status: "pending",
  expires_at: iso(now - expiresAgo),
  created_at: iso(now - expiresAgo - 15 * MIN),
  ...extra,
});

// [row, where it shows, what to try]
const scenarios = [
  // --- Unconfirmed QRs page ---
  [qr("NEVER", "Test Never Checked", 3 * HOUR), "Unconfirmed QRs → Needs check, red \"Never checked\"", "Check with ABA: PayWay does not know it → \"not paid\", badge turns yellow"],
  [qr("AGAIN", "Test Check Again", 2 * DAY, { last_checked_at: iso(now - 2 * DAY + HOUR) }), "Unconfirmed QRs → Needs check, yellow \"Check again\"", "checked only 1 h after expiry, so it is not safe to forget yet"],
  [qr("DONE", "Test Settled", 3 * DAY, { last_checked_at: iso(now - 2 * DAY + HOUR) }), "Unconfirmed QRs → All expired only, gray \"Checked: not paid\"", "checked 25 h after expiry: safe, not in Needs check"],
  [qr("FRESH", "Test Just Expired", 30_000), "hidden for 2 minutes, then Needs check", "a QR paid in its last seconds may still be confirming"],
  [qr("FAILED", "Test Failed", 5 * HOUR, { status: "failed", last_checked_at: iso(now - 4 * HOUR) }), "not listed", "PayWay refused it"],
  // --- Cleanup (runs on admin page views, once an hour per server: restart `npm run dev` to run it now) ---
  [qr("OLDKEEP", "Test Old Unchecked", 8 * DAY), "Unconfirmed QRs (8 days old, never checked)", "must SURVIVE the cleanup: a paid one would be lost otherwise"],
  [qr("OLDGONE", "Test Old Settled", 8 * DAY, { last_checked_at: iso(now - 6 * DAY) }), "Unconfirmed QRs → All expired", "must be DELETED by the cleanup (old and checked 2 days after expiry)"],
  // --- Student app: payments that must block or allow paying again (room, grade, school, month as printed below) ---
  [qr("APPROVED", "Test Already Paid", 6 * HOUR), "Payments → Approved", "student app, same name: blocked \"has already paid … You do not need to pay again\". Also try \"paid already test\" (any case/order)"],
  [qr("REVIEW", "Test Wrong Amount", 7 * HOUR), "Payments → Pending, note CHECK AMOUNT", "student app: blocked \"amount is different… do not pay again\". Approve it in admin → becomes \"already paid\"; reject → student may pay again"],
  [qr("REJECTED", "Test Rejected Pay", 8 * HOUR), "Payments → Rejected", "student app: ALLOWED to make a new QR (office refunded)"],
  [qr("OPEN", "Test Open Qr", -15 * MIN), "not listed (still payable 15 min)", "student app: shows THIS same QR again, no new QR made (QR image is fake, do not scan)"],
  // --- Too many QRs: 6 in the last hour for one student (the limit) ---
  ...[1, 2, 3, 4, 5, 6].map((i) => [qr(`LIMIT${i}`, "Test Too Many", 20 * MIN - i * MIN, { status: "failed" }), i === 1 ? "not listed" : null, i === 1 ? "student app, \"Test Too Many\": blocked \"Too many payment QRs were made\"" : null]),
];
const rows = scenarios.map(([r]) => r);

const ins = await supabase.from("payway_transactions").insert(rows);
if (ins.error) {
  if (/last_checked_at/.test(ins.error.message)) console.error("Run migration 20261201300000_payway_last_checked.sql first.");
  throw new Error(ins.error.message);
}

/** Record a QR as paid, the way the user app's syncPayment does: right amount → approved, else pending review. */
async function pay(tranId, received, finalStatus) {
  const tx = rows.find((r) => r.tran_id === tranId);
  const expected = Number(tx.amount);
  const matches = Math.abs(received - expected) <= 0.001;
  const at = new Date().toISOString();
  const status = finalStatus ?? (matches ? "approved" : "pending");
  const sub = await supabase
    .from("payment_submissions")
    .insert({
      room: tx.room,
      student_name: tx.student_name,
      grade: tx.grade,
      institution: tx.institution,
      for_month: tx.for_month,
      slip_path: null,
      status,
      reviewed_at: status === "pending" ? null : at,
      admin_note: status === "rejected"
        ? `TEST · rejected and refunded (seed script)`
        : matches
        ? `TEST PAYMENT (seed script, no money received) · ${expected.toFixed(2)} ${tx.currency}`
        : `TEST · CHECK AMOUNT: PayWay received ${received.toFixed(2)} ${tx.currency}, the fee was ${expected.toFixed(2)} ${tx.currency}. Approve, or refund and reject.`,
      amount: received,
      currency: tx.currency,
      payway_tran_id: tx.tran_id,
      payway_apv: "TEST",
      paid_at: at,
    })
    .select("id, reference")
    .single();
  if (sub.error) throw new Error(sub.error.message);
  const up = await supabase.from("payway_transactions").update({ status: "paid", submission_id: sub.data.id, last_checked_at: at }).eq("tran_id", tx.tran_id);
  if (up.error) throw new Error(up.error.message);
  return sub.data.reference;
}

const refs = {
  APPROVED: await pay(`TEST${stamp}APPROVED`, FEE),
  REVIEW: await pay(`TEST${stamp}REVIEW`, Math.max(1, FEE - 5)),
  REJECTED: await pay(`TEST${stamp}REJECTED`, FEE, "rejected"),
};

console.log(`Test details: room ${ROOM} · ${GRADE} · ${INST} · month ${ym} · fee $${FEE}`);
if (!(setFee > 0)) console.log("!! No monthly fee in admin Settings: the student app stops at \"fee is not set\". Set it (to $45 for these rows) first.");
console.log(`   The student app only offers months open in Settings → Payment schedule. Not ${ym}? Re-seed with --month YYYY-MM.\n`);
for (const [r, where, what] of scenarios) {
  if (!where) continue;
  const suffix = r.tran_id.slice(4 + stamp.length).replace(/\d$/, "");
  const ref = refs[suffix] ? ` (ref ${refs[suffix]})` : "";
  console.log(`${r.tran_id.padEnd(20)} ${r.student_name}\n    where: ${where}${ref}\n    test:  ${what}`);
}
console.log("\nAutomatic checks: npm run test-qrs:verify   ·   Remove everything: npm run test-qrs:clear");
