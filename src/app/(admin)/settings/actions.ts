"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { dbErrorMessage, formToObject, runAction } from "@/lib/actions";
import { editAdminSchema, newAdminSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/types";
import { getT } from "@/i18n/server";
import { closedDaysToday } from "@/lib/format";
import { isDate, isMonth, lastDayOf, monthName, NOTE_MAX, parsePeriods, payForChoices, shiftMonth, type PaymentDefault, type PaymentPeriod } from "@/lib/payment-periods";

/** Set the monthly fee (USD) that every dynamic ABA PayWay KHQR on the payment form asks for. */
export async function updateMonthlyFee(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const raw = String(formData.get("fee") ?? "").trim().replace(/^\$/, "");
    const fee = Number(raw);
    if (!/^\d+(\.\d{1,2})?$/.test(raw) || !(fee >= 0.01 && fee <= 100000)) {
      return { ok: false, error: "Enter the fee in US dollars, e.g. 45 or 45.50.", fieldErrors: { fee: ["Enter an amount between 0.01 and 100000, at most 2 decimals."] } };
    }
    const supabase = await createClient();
    const { error } = await supabase.from("app_settings").update({ monthly_fee_usd: fee, updated_by: admin.id }).eq("id", 1);
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/settings");
    return { ok: true, message: (await getT())("Monthly fee set to {fee}. New payment QRs use this amount.", { fee: `$${fee.toFixed(2)}` }) };
  });
}

type HistoryRow = {
  action: "saved" | "removed" | "default_saved" | "default_reset";
  month?: string | null;
  opens?: string | null;
  closes?: string | null;
  note?: string | null;
  rule?: Omit<PaymentDefault, "note"> | null;
};

const HISTORY_MIGRATION = "Run the payment schedule history migration (20261201500000_payment_schedule_history.sql) in Supabase first.";

/**
 * Add rows to the payment schedule history (never changed or deleted). The change itself
 * is already saved; if the history could not be written (e.g. its migration has not run
 * yet), the returned text is added to the success message instead of failing the change.
 */
async function logHistory(adminId: string, rows: HistoryRow[]): Promise<string | null> {
  if (rows.length === 0) return null;
  const supabase = await createClient();
  const { error } = await supabase.from("payment_schedule_history").insert(rows.map((r) => ({ ...r, admin_id: adminId })));
  if (!error) return null;
  console.error("[settings] payment schedule history", error.message);
  return error.code === "42P01" || error.code === "PGRST205" ? HISTORY_MIGRATION : `The history was not saved: ${dbErrorMessage(error)}`;
}

/** The success message, with a note when the history could not be written. */
function withHistoryNote(message: string, note: string | null): string {
  return note ? `${message} ${note}` : message;
}

/**
 * Read the saved month dates, change them with `change`, and save them. Months older than
 * two months leave this live list (it stays short), but stay in the history.
 */
async function writePeriods(adminId: string, change: (periods: PaymentPeriod[]) => PaymentPeriod[]): Promise<ActionResult | null> {
  const supabase = await createClient();
  const { data, error: readErr } = await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle();
  if (readErr) return { ok: false, error: dbErrorMessage(readErr) };
  if (data && !("payment_periods" in data)) {
    return { ok: false, error: "Run the payment schedule migration (20261201400000_payment_periods.sql) in Supabase first." };
  }
  const oldest = shiftMonth(closedDaysToday().slice(0, 7), -2);
  const next = change(parsePeriods(data?.payment_periods))
    .filter((p) => p.month >= oldest)
    .sort((a, b) => a.month.localeCompare(b.month));
  const { error } = await supabase.from("app_settings").update({ payment_periods: next, updated_by: adminId }).eq("id", 1);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  revalidatePath("/settings");
  return null;
}

/**
 * Add or change a payment schedule: residents can pay from the open date to the close
 * date (Phnom Penh, both included), and those payments count as `month` ("Pays for"):
 * the open date's month, or the month after it (25 Nov → 5 Dec can pay for December).
 * That month no longer follows the default schedule.
 * `replaces` = the month this schedule was before it was changed (it is removed).
 */
export async function savePaymentPeriod(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const opens = String(formData.get("opens") ?? "").trim();
    const closes = String(formData.get("closes") ?? "").trim();
    const replaces = String(formData.get("replaces") ?? "").trim();
    const note = String(formData.get("note") ?? "").trim().replace(/\s+/g, " ");
    if (!isDate(opens)) return { ok: false, error: "Choose the open day." };
    if (!isDate(closes)) return { ok: false, error: "Choose the close day." };
    if (closes < opens) return { ok: false, error: "The close day must be on or after the open day." };
    if (closes > lastDayOf(shiftMonth(opens.slice(0, 7), 1))) return { ok: false, error: "The close day can be at most the end of the month after the open day." };
    // The month these payments count for, chosen by the admin ("Pays for"); older pages send none = the open date's month.
    const month = String(formData.get("month") ?? "").trim() || opens.slice(0, 7);
    if (!isMonth(month) || !payForChoices(opens, closes).includes(month)) {
      return { ok: false, error: "Choose the month these payments are for: the open date's month, or the month after when payments close in it." };
    }
    const thisMonth = closedDaysToday().slice(0, 7);
    if (month < shiftMonth(thisMonth, -2) || month > shiftMonth(thisMonth, 24)) return { ok: false, error: "This month cannot be scheduled." };
    if (note.length > NOTE_MAX) return { ok: false, error: "The note is too long.", fieldErrors: { note: ["At most 300 characters."] } };

    // One schedule per month: adding (no `replaces`) to a month that already has its own
    // dates is refused, so nothing is overwritten by mistake; Edit sends replaces = that month.
    // (`replaces` naming another month moves that schedule here, as older pages did.)
    let movedFrom: PaymentPeriod | undefined;
    let taken = false;
    const failed = await writePeriods(admin.id, (all) => {
      if (replaces !== month && all.some((p) => p.month === month)) {
        taken = true;
        return all;
      }
      movedFrom = replaces && replaces !== month ? all.find((p) => p.month === replaces) : undefined;
      return [...all.filter((p) => p.month !== month && p.month !== replaces), { month, opens, closes, note: note || null }];
    });
    if (failed) return failed;
    if (taken) {
      const t = await getT();
      return { ok: false, error: t("{month} already has its own dates. Use Edit to change them.", { month: t.date(monthName(month)) }) };
    }
    const note2 = await logHistory(admin.id, [
      ...(movedFrom ? [{ action: "removed" as const, month: movedFrom.month, opens: movedFrom.opens, closes: movedFrom.closes, note: movedFrom.note ?? null }] : []),
      { action: "saved", month, opens, closes, note: note || null },
    ]);
    const t = await getT();
    return { ok: true, message: withHistoryNote(t("Payment schedule for {month} saved.", { month: t.date(monthName(month)) }), note2 && t(note2)) };
  });
}

/** Remove a month's own dates, so it follows the default schedule again. */
export async function clearPaymentPeriod(month: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    if (!isMonth(month)) return { ok: false, error: "This month cannot be scheduled." };
    let removed: PaymentPeriod | undefined;
    const failed = await writePeriods(admin.id, (all) => {
      removed = all.find((p) => p.month === month);
      return all.filter((p) => p.month !== month);
    });
    if (failed) return failed;
    // The removed dates stay in the history.
    const note2 = removed
      ? await logHistory(admin.id, [{ action: "removed", month, opens: removed.opens, closes: removed.closes, note: removed.note ?? null }])
      : null;
    const t = await getT();
    return {
      ok: true,
      message: withHistoryNote(t("Schedule for {month} removed. It follows the default schedule again.", { month: t.date(monthName(month)) }), note2 && t(note2)),
    };
  });
}

/** Remove the own dates of several months at once (Coming months → Reset to default); they stay in the history. */
export async function resetPaymentPeriods(months: string[]): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    if (!Array.isArray(months) || months.length === 0 || months.length > 60 || !months.every((m) => typeof m === "string" && isMonth(m))) {
      return { ok: false, error: "This month cannot be scheduled." };
    }
    let removed: PaymentPeriod[] = [];
    const failed = await writePeriods(admin.id, (all) => {
      removed = all.filter((p) => months.includes(p.month));
      return all.filter((p) => !months.includes(p.month));
    });
    if (failed) return failed;
    const note = await logHistory(
      admin.id,
      removed.map((p) => ({ action: "removed" as const, month: p.month, opens: p.opens, closes: p.closes, note: p.note ?? null })),
    );
    const t = await getT();
    return { ok: true, message: withHistoryNote(t("Reset to default: {count} month(s) follow the default schedule again.", { count: removed.length }), note && t(note)) };
  });
}

/**
 * Set the payment schedule every month follows, e.g. open on the 25th of the month before, close on the 10th.
 * With reset=1 it goes back to the built-in default (the 3rd → the 2nd of the next month).
 */
export async function savePaymentDefault(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    let value: PaymentDefault | null = null;
    if (formData.get("reset") !== "1") {
      const opensDay = Number(formData.get("opensDay"));
      const closesDay = Number(formData.get("closesDay"));
      const opensIn = String(formData.get("opensIn"));
      const closesIn = String(formData.get("closesIn"));
      const note = String(formData.get("note") ?? "").trim().replace(/\s+/g, " ");
      const day = (n: number) => Number.isInteger(n) && n >= 1 && n <= 31;
      if (!day(opensDay)) return { ok: false, error: "Choose the open day.", fieldErrors: { opensDay: ["Enter a day from 1 to 31."] } };
      if (!day(closesDay)) return { ok: false, error: "Choose the close day.", fieldErrors: { closesDay: ["Enter a day from 1 to 31."] } };
      if ((opensIn !== "previous" && opensIn !== "same") || (closesIn !== "same" && closesIn !== "next")) return { ok: false, error: "Choose the month." };
      // At most from the month before to the month itself, or from the month itself to the month after.
      if (opensIn === "previous" && closesIn === "next") {
        return { ok: false, error: "The close day can be at most the end of the month after the open day." };
      }
      if (opensIn === "same" && closesIn === "same" && closesDay < opensDay) {
        return { ok: false, error: "The close day must be on or after the open day.", fieldErrors: { closesDay: ["The close day must be on or after the open day."] } };
      }
      if (note.length > NOTE_MAX) return { ok: false, error: "The note is too long.", fieldErrors: { note: ["At most 300 characters."] } };
      value = { opensDay, opensIn, closesDay, closesIn, note: note || null };
    }

    const supabase = await createClient();
    const { data, error: readErr } = await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle();
    if (readErr) return { ok: false, error: dbErrorMessage(readErr) };
    if (data && !("payment_default" in data)) {
      return { ok: false, error: "Run the payment schedule migration (20261201400000_payment_periods.sql) in Supabase first." };
    }
    const { error } = await supabase.from("app_settings").update({ payment_default: value, updated_by: admin.id }).eq("id", 1);
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/settings");
    const note2 = await logHistory(admin.id, [
      value
        ? { action: "default_saved", rule: { opensDay: value.opensDay, opensIn: value.opensIn, closesDay: value.closesDay, closesIn: value.closesIn }, note: value.note }
        : { action: "default_reset" },
    ]);
    const t = await getT();
    const done = t(value ? "Default schedule saved." : "Default schedule reset: each month opens on the 3rd and closes on the 2nd of the next month.");
    return { ok: true, message: withHistoryNote(done, note2 && t(note2)) };
  });
}

/**
 * Set the message residents see when a month's payment time has ended or payments
 * are closed (e.g. who to call). Empty = the built-in text.
 */
export async function savePaymentClosedMessage(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const text = String(formData.get("message") ?? "").trim().replace(/\s+/g, " ");
    if (text.length > NOTE_MAX) return { ok: false, error: "The note is too long.", fieldErrors: { message: ["At most 300 characters."] } };
    const supabase = await createClient();
    const { data, error: readErr } = await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle();
    if (readErr) return { ok: false, error: dbErrorMessage(readErr) };
    if (data && !("payment_closed_message" in data)) {
      return { ok: false, error: "Run the payment schedule migration (20261201400000_payment_periods.sql) in Supabase first." };
    }
    const { error } = await supabase.from("app_settings").update({ payment_closed_message: text || null, updated_by: admin.id }).eq("id", 1);
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/settings");
    return { ok: true, message: "Closed message saved." };
  });
}

export async function createAdmin(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin({ superAdmin: true });
    const input = newAdminSchema.parse(formToObject(formData));
    const service = createServiceClient();
    const { data, error } = await service.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
    });
    if (error || !data.user) return { ok: false, error: error?.message ?? "Could not create user" };

    // Insert through the caller's session so RLS (super admin) and the audit trigger apply.
    const supabase = await createClient();
    const { error: insErr } = await supabase.from("admins").insert({
      id: data.user.id,
      username: input.username,
      email: input.email.toLowerCase(),
      full_name: input.username,
      role: input.role,
    });
    if (insErr) {
      await service.auth.admin.deleteUser(data.user.id);
      return { ok: false, error: dbErrorMessage(insErr) };
    }
    revalidatePath("/settings");
    return { ok: true, message: (await getT())("Administrator {name} created. Share the password securely.", { name: input.username }) };
  });
}

export async function setAdminActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin({ superAdmin: true });
    const supabase = await createClient();
    const { error } = await supabase.from("admins").update({ is_active: active }).eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/settings");
    return { ok: true, message: active ? "Administrator activated." : "Administrator deactivated. They can no longer sign in." };
  });
}

/** How many active super admins exist besides `exceptId` (to avoid removing the last one). */
async function otherActiveSuperAdmins(exceptId: string): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("admins")
    .select("id", { count: "exact", head: true })
    .eq("role", "super_admin")
    .eq("is_active", true)
    .neq("id", exceptId);
  return count ?? 0;
}

export async function updateAdmin(id: string, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const me = await assertAdmin({ superAdmin: true });
    const adminId = z.uuid().parse(id);
    const input = editAdminSchema.parse(formToObject(formData));
    const isSelf = adminId === me.id;
    const email = input.email.toLowerCase();

    const supabase = await createClient();
    const { data: current, error: getErr } = await supabase.from("admins").select("*").eq("id", adminId).maybeSingle();
    if (getErr) return { ok: false, error: dbErrorMessage(getErr) };
    if (!current) return { ok: false, error: "Administrator not found." };

    const role = isSelf ? current.role : (input.role ?? current.role);
    if (current.role === "super_admin" && role !== "super_admin" && (await otherActiveSuperAdmins(adminId)) === 0) {
      return { ok: false, error: "At least one active super administrator is required." };
    }

    // Sign-in email and password live in Supabase Auth.
    const service = createServiceClient();
    const emailChanged = email !== current.email;
    if (emailChanged || input.password) {
      const { error } = await service.auth.admin.updateUserById(adminId, {
        ...(emailChanged ? { email, email_confirm: true } : {}),
        ...(input.password ? { password: input.password } : {}),
      });
      if (error) return { ok: false, error: error.message };
    }

    // Profile row through the caller's session so RLS and the audit trigger apply.
    const { error } = await supabase.from("admins").update({ username: input.username, full_name: input.username, email, role }).eq("id", adminId);
    if (error) {
      if (emailChanged) await service.auth.admin.updateUserById(adminId, { email: current.email, email_confirm: true });
      return { ok: false, error: dbErrorMessage(error) };
    }
    revalidatePath("/", "layout");
    return { ok: true, message: input.password ? "Administrator updated and password reset." : "Administrator updated." };
  });
}

export async function deleteAdmin(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await assertAdmin({ superAdmin: true });
    const adminId = z.uuid().parse(id);
    if (adminId === me.id) return { ok: false, error: "You cannot remove your own account." };

    const supabase = await createClient();
    const { data: target } = await supabase.from("admins").select("role, is_active").eq("id", adminId).maybeSingle();
    if (!target) return { ok: false, error: "Administrator not found." };
    if (target.role === "super_admin" && target.is_active && (await otherActiveSuperAdmins(adminId)) === 0) {
      return { ok: false, error: "At least one active super administrator is required." };
    }

    // Delete the profile row under the caller's session (audit log records who did it).
    // If the admins_delete policy migration isn't applied yet, this removes 0 rows and
    // the auth-user delete below removes the row through the foreign-key cascade instead.
    const { error } = await supabase.from("admins").delete().eq("id", adminId);
    if (error) return { ok: false, error: dbErrorMessage(error) };

    const { error: authErr } = await createServiceClient().auth.admin.deleteUser(adminId);
    if (authErr) return { ok: false, error: (await getT())("Could not delete sign-in account: {error}", { error: authErr.message }) };

    revalidatePath("/settings");
    return { ok: true, message: "Administrator removed. They can no longer sign in." };
  });
}
