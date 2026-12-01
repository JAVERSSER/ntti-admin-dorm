#!/usr/bin/env node
/**
 * Automatic checks for the payment safeguards, using the data from seed-unconfirmed-qrs.mjs.
 *   npm run test-qrs:verify               database rules + seeded scenarios + ABA check security
 *   npm run test-qrs:verify -- --cleanup  also run the real cleanup (admin app must be running,
 *                                         ADMIN_URL defaults to http://localhost:3000) and check
 *                                         that an unchecked old QR is kept and a settled one deleted.
 * Every row this script tries to write starts with "TEST" and is removed again.
 * Exit code 1 when any check fails.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });
const DAY = 24 * 60 * 60_000;
let failed = 0;
const ok = (pass, label, detail = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "  PASS" : "  FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
};

// ---------------------------------------------------------------------------------------------
console.log("Database rules (bad data must be refused):");
const base = {
  room: "T999", student_name: "Test Rule", grade: "Test", institution: "Test", for_month: "2026-12-01",
  amount: 10, currency: "USD", qr_string: "TEST", qr_image: "data:image/png;base64,", expires_at: new Date().toISOString(),
};
const stamp = String(Date.now()).slice(-6);
async function refused(label, table, row) {
  const res = await supabase.from(table).insert(row).select();
  ok(!!res.error, label, res.error?.code ?? "was accepted!");
  // Accepted by mistake: remove it again.
  if (!res.error && table === "payway_transactions") await supabase.from(table).delete().eq("tran_id", row.tran_id);
  if (!res.error && table === "payment_submissions") await supabase.from(table).delete().in("id", res.data.map((r) => r.id));
}
await refused("QR amount 0", "payway_transactions", { ...base, tran_id: `TEST${stamp}R1`, amount: 0 });
await refused("QR negative amount", "payway_transactions", { ...base, tran_id: `TEST${stamp}R2`, amount: -5 });
await refused("QR id longer than 20 characters", "payway_transactions", { ...base, tran_id: `TEST${stamp}TOOLONGTOOLONG` });
await refused("QR unknown status \"refunded\"", "payway_transactions", { ...base, tran_id: `TEST${stamp}R3`, status: "refunded" });

const dupe = await supabase.from("payway_transactions").select("tran_id").like("tran_id", "TEST%").limit(1).maybeSingle();
if (dupe.data) await refused("the same QR id twice", "payway_transactions", { ...base, tran_id: dupe.data.tran_id });

const paid = await supabase.from("payment_submissions").select("*").like("payway_tran_id", "TEST%").limit(1).maybeSingle();
if (paid.data) {
  // Copy the row minus the columns the database fills in itself.
  const copy = { ...paid.data };
  for (const k of ["id", "reference", "created_at", "updated_at"]) delete copy[k];
  await refused("one QR recorded as two payments (double payment)", "payment_submissions", copy);
  await refused("payment for day 15 of a month", "payment_submissions", { ...copy, payway_tran_id: `TEST${stamp}R4`, for_month: "2026-12-15" });
  await refused("payment status \"refunded\"", "payment_submissions", { ...copy, payway_tran_id: `TEST${stamp}R5`, status: "refunded" });
  await refused("payment in EUR", "payment_submissions", { ...copy, payway_tran_id: `TEST${stamp}R6`, currency: "EUR" });
} else {
  console.log("  SKIP  payment rules: run npm run test-qrs:seed first");
}

// ---------------------------------------------------------------------------------------------
console.log("\nSeeded scenarios:");
const { data: qrs, error } = await supabase
  .from("payway_transactions")
  .select("tran_id, status, expires_at, last_checked_at, submission_id, amount")
  .like("tran_id", "TEST%");
if (error) throw new Error(error.message);
const subs = (await supabase.from("payment_submissions").select("id, status, amount, payway_tran_id").like("payway_tran_id", "TEST%")).data ?? [];
const bySuffix = (s) => qrs.filter((q) => q.tran_id.replace(/^TEST\d{6}/, "") === s);
const settled = (q) => q.status !== "pending" || (q.last_checked_at != null && Date.parse(q.last_checked_at) >= Date.parse(q.expires_at) + DAY);
const listed = (q) => q.status === "pending" && Date.parse(q.expires_at) < Date.now() - 2 * 60_000; // Unconfirmed QRs page
const needsCheck = (q) => listed(q) && !settled(q);

if (!qrs.length) console.log("  SKIP  nothing seeded: run npm run test-qrs:seed first");
const expect = (suffix, label, test) => {
  const list = bySuffix(suffix);
  if (list.length) ok(list.every(test), `${suffix}: ${label}`, `${list.length} found`);
};
expect("NEVER", "in Needs check", needsCheck);
expect("AGAIN", "in Needs check (checked too soon after expiry)", needsCheck);
expect("DONE", "in All expired only, not Needs check", (q) => listed(q) && !needsCheck(q));
expect("FRESH", "hidden for the first 2 minutes after expiry", (q) => !listed(q) || Date.now() - Date.parse(q.expires_at) >= 2 * 60_000);
expect("FAILED", "not listed", (q) => !listed(q));
expect("OPEN", "still payable, not listed", (q) => q.status === "pending" && Date.parse(q.expires_at) > Date.now());
expect("OLDKEEP", "kept for the office to check (not settled)", (q) => !settled(q));
const linked = (status) => (q) => q.status === "paid" && subs.some((s) => s.id === q.submission_id && s.status === status && s.payway_tran_id === q.tran_id);
expect("APPROVED", "paid → one approved payment, full amount", (q) => linked("approved")(q) && subs.some((s) => s.id === q.submission_id && Number(s.amount) === Number(q.amount)));
expect("REVIEW", "paid wrong amount → payment waiting review", linked("pending"));
expect("REJECTED", "paid → payment rejected by office", linked("rejected"));
const limit = qrs.filter((q) => /^TEST\d{6}LIMIT\d$/.test(q.tran_id));
if (limit.length) ok(limit.length % 6 === 0, "LIMIT: 6 QRs per set (the hourly limit per student)", `${limit.length} found`);
ok(new Set(subs.map((s) => s.payway_tran_id)).size === subs.length, "no QR has two payments");

// ---------------------------------------------------------------------------------------------
console.log("\n\"Check with ABA\" security (user app):");
const userApp = process.env.USER_APP_URL?.trim().replace(/\/+$/, "");
if (!userApp) {
  console.log("  SKIP  USER_APP_URL is not set in admin/.env.local");
} else {
  try {
    const call = (auth) =>
      fetch(`${userApp}/api/payway/recheck`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(auth && { authorization: auth }) },
        body: JSON.stringify({ tranIds: ["TEST000000NEVER"] }),
        signal: AbortSignal.timeout(15_000),
      });
    ok((await call(null)).status === 401, "no secret → refused (401)");
    ok((await call("Bearer wrong-secret")).status === 401, "wrong secret → refused (401)");
    const secret = process.env.ADMIN_RECHECK_SECRET?.trim();
    if (secret) {
      const res = await call(`Bearer ${secret}`);
      const body = await res.json().catch(() => ({}));
      ok(res.ok && body.results?.[0]?.state !== "paid", "right secret → answers, unknown QR is not \"paid\"", `${res.status} ${body.results?.[0]?.state ?? ""}`);
    }
  } catch (e) {
    console.log(`  SKIP  user app not reachable at ${userApp} (${e.message})`);
  }
}

// ---------------------------------------------------------------------------------------------
if (process.argv.includes("--cleanup")) {
  console.log("\nCleanup (never delete a QR that might be paid):");
  const admin = (process.env.ADMIN_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const cron = process.env.CRON_SECRET;
  const keep = bySuffix("OLDKEEP"), gone = bySuffix("OLDGONE");
  if (!cron) console.log("  SKIP  CRON_SECRET is not set in admin/.env.local");
  else if (!keep.length || !gone.length) console.log("  SKIP  no OLDKEEP/OLDGONE rows: run npm run test-qrs:seed first");
  else {
    try {
      const res = await fetch(`${admin}/api/cron/daily`, { headers: { authorization: `Bearer ${cron}` }, signal: AbortSignal.timeout(60_000) });
      ok(res.ok, "cleanup ran", String(res.status));
      const left = new Set(((await supabase.from("payway_transactions").select("tran_id").like("tran_id", "TEST%")).data ?? []).map((q) => q.tran_id));
      ok(keep.every((q) => left.has(q.tran_id)), "OLDKEEP (never checked) was kept");
      ok(gone.every((q) => !left.has(q.tran_id)), "OLDGONE (checked, not paid) was deleted");
      ok(bySuffix("NEVER").every((q) => left.has(q.tran_id)), "recent QRs were not touched");
    } catch (e) {
      console.log(`  SKIP  admin app not reachable at ${admin} (${e.message})`);
    }
  }
}

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
