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
import { NOTE_MAX, ruleFromSimple, GRACE_MAX, type PaymentDefault } from "@/lib/payment-periods";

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

/**
 * Set the payment schedule every month follows, from two answers: each month is its
 * calendar month, students can still pay it graceDays (0–28) days after it ends, and
 * payAhead=1 lets them also pay next month early (each month opens a month early). With reset=1 it goes back to the built-in default (the 3rd → the 2nd of the next month).
 * Every month follows this one schedule: dates once set for a single month
 * (app_settings.payment_periods) are removed, as there is no longer a place to see or change them.
 */
export async function savePaymentDefault(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    let value: PaymentDefault | null = null;
    if (formData.get("reset") !== "1") {
      const graceDays = Number(formData.get("graceDays"));
      const payAhead = formData.get("payAhead") === "1";
      const note = String(formData.get("note") ?? "").trim().replace(/\s+/g, " ");
      if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > GRACE_MAX) {
        return { ok: false, error: "Choose how many extra days residents have to pay.", fieldErrors: { graceDays: [(await getT())("Choose from 0 to {n} days.", { n: GRACE_MAX })] } };
      }
      if (note.length > NOTE_MAX) return { ok: false, error: "The note is too long.", fieldErrors: { note: ["At most 300 characters."] } };
      value = { ...ruleFromSimple({ graceDays, payAhead }), note: note || null };
    }

    const supabase = await createClient();
    const { data, error: readErr } = await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle();
    if (readErr) return { ok: false, error: dbErrorMessage(readErr) };
    if (data && !("payment_default" in data)) {
      return { ok: false, error: "Run the payment schedule migration (20261201400000_payment_periods.sql) in Supabase first." };
    }
    const { error } = await supabase.from("app_settings").update({ payment_default: value, payment_periods: [], updated_by: admin.id }).eq("id", 1);
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/settings");
    const t = await getT();
    return { ok: true, message: t(value ? "Default schedule saved." : "Default schedule reset: each month opens on the 3rd and closes on the 2nd of the next month.") };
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

/**
 * Turn new payment QRs on or off for residents. While off, the payment form shows
 * "Payments are closed" with the closed message; QRs already shown are still recorded when paid.
 */
export async function setPaymentQrEnabled(enabled: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    if (typeof enabled !== "boolean") return { ok: false, error: "Invalid request." };
    const supabase = await createClient();
    const { data, error: readErr } = await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle();
    if (readErr) return { ok: false, error: dbErrorMessage(readErr) };
    if (data && !("payment_qr_enabled" in data)) {
      return { ok: false, error: "Run the payment QR migration (20261202200000_payment_qr_switch.sql) in Supabase first." };
    }
    const { error } = await supabase.from("app_settings").update({ payment_qr_enabled: enabled, updated_by: admin.id }).eq("id", 1);
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/settings");
    return {
      ok: true,
      message: enabled ? "Payment QR turned on. Residents can pay again." : "Payment QR turned off. Residents cannot make new payment QRs.",
    };
  });
}

export async function createAdmin(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin({ superAdmin: true });
    const input = newAdminSchema.parse(formToObject(formData));
    const service = createServiceClient();
    const { data, error } = await service.auth.admin.createUser({
      email: input.email,
      ...(input.password ? { password: input.password } : {}),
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
    const t = await getT();
    return {
      ok: true,
      message: input.password
        ? t("Administrator {name} created. Share the password securely.", { name: input.username })
        : t("Administrator {name} created without a password. Set one with Edit before they can sign in.", { name: input.username }),
    };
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
