"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, runAction } from "@/lib/actions";
import { cashPaymentSchema, type ManualMethod } from "@/lib/validation";
import { closedDaysToday, formatDate, formatMonth } from "@/lib/format";
import { nameKey } from "@/lib/match";
import { addDays, parseDefault, parsePeriods, periodFor } from "@/lib/payment-periods";
import { CASH_BACK_DAYS } from "@/lib/cash-options";
import type { ActionResult } from "@/lib/types";
import { receiptLink } from "@/lib/receipt";

export type CashRecorded = { reference: string; receiptNo: string | null; method: ManualMethod; studentName: string; monthLabel: string; amount: string; late: boolean; receiptUrl: string | null };
import { getT } from "@/i18n/server";

function escapeLike(v: string) {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Add a payment by hand (cash at the office, bank transfer to the office, or other), as an
 * approved payment marked with its method. Any month can be chosen, also one whose payment
 * time has ended; the payment is then marked late.
 * Received after the month's last day to pay → also marked late (and an open late-payment
 * permission of theirs for that month is closed with this payment).
 */
export async function recordCashPayment(formData: FormData): Promise<ActionResult<CashRecorded>> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const t = await getT();
    const input = cashPaymentSchema.parse({
      room: formData.get("room"),
      student_name: formData.get("student_name"),
      grade: formData.get("grade"),
      institution: formData.get("institution"),
      for_month: formData.get("for_month"),
      amount: formData.get("amount"),
      received_on: formData.get("received_on"),
      note: formData.get("note"),
      method: formData.get("method") ?? undefined,
      transfer_ref: formData.get("transfer_ref"),
    });
    const today = closedDaysToday();
    if (input.received_on > today || input.received_on < addDays(today, -CASH_BACK_DAYS)) {
      return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: { received_on: [t("Choose a day in the last {n} days.", { n: CASH_BACK_DAYS })] } };
    }

    const supabase = await createClient();
    const forMonth = `${input.for_month}-01`;
    const monthLabel = t.date(formatMonth(forMonth));
    const key = nameKey(input.student_name);
    const room = escapeLike(input.room);

    const [settingsRes, paidRes, gradeRes, schoolRes] = await Promise.all([
      supabase.from("app_settings").select("payment_periods, payment_default").eq("id", 1).maybeSingle(),
      supabase.from("payment_submissions").select("reference, student_name").eq("status", "approved").eq("for_month", forMonth).ilike("room", room).limit(1000),
      supabase.from("grades").select("name").eq("is_active", true).eq("name", input.grade).maybeSingle(),
      supabase.from("institutions").select("code").eq("is_active", true).eq("code", input.institution).maybeSingle(),
    ]);
    // Grade and school come from the Setup lists only (the form shows them as dropdowns).
    if (gradeRes.error || schoolRes.error) return { ok: false, error: dbErrorMessage(gradeRes.error ?? schoolRes.error) };
    if (!gradeRes.data || !schoolRes.data) {
      return {
        ok: false,
        error: "Please correct the highlighted fields.",
        fieldErrors: {
          ...(!gradeRes.data && { grade: [t("Choose a grade from Setup → Grades.")] }),
          ...(!schoolRes.data && { institution: [t("Choose a school from Setup → Schools.")] }),
        },
      };
    }
    if (settingsRes.error || paidRes.error) return { ok: false, error: dbErrorMessage(settingsRes.error ?? paidRes.error) };
    const paid = paidRes.data.find((r) => nameKey(r.student_name as string) === key);
    if (paid) {
      return { ok: false, error: t("{name} has already paid for {month} (reference {reference}).", { name: input.student_name, month: monthLabel, reference: paid.reference as string }) };
    }

    const period = periodFor(input.for_month, parsePeriods(settingsRes.data?.payment_periods), parseDefault(settingsRes.data?.payment_default));
    const isLate = input.received_on > period.closes;

    const now = new Date();
    const receivedAt = input.received_on === today ? now.toISOString() : `${input.received_on}T12:00:00+07:00`;
    const how = { cash: "Cash", bank: "Bank transfer", other: "Payment (other)" }[input.method];
    const note = [
      `${how} received by ${admin.full_name} on ${formatDate(input.received_on)} · ${input.amount.toFixed(2)} USD`,
      input.transfer_ref && `Transaction ${input.transfer_ref}`,
      isLate && `LATE: the last day to pay was ${formatDate(period.closes)}`,
      input.note,
    ]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 500);

    const { data: row, error } = await supabase
      .from("payment_submissions")
      .insert({
        room: input.room,
        student_name: input.student_name,
        grade: input.grade,
        institution: input.institution,
        for_month: forMonth,
        slip_path: null,
        status: "approved",
        amount: input.amount,
        currency: "USD",
        paid_at: receivedAt,
        admin_note: note,
        reviewed_by: admin.id,
        reviewed_at: now.toISOString(),
        is_cash: input.method === "cash",
        manual_method: input.method,
        received_by: admin.id,
        is_late: isLate,
      })
      .select("id, reference, receipt_no")
      .single();
    if (error) return { ok: false, error: dbErrorMessage(error) };

    revalidatePath("/payments");
    revalidatePath("/residents");
    revalidatePath("/overview");
    const reference = row.reference as string;
    const no = (row.receipt_no as string | null) ?? reference;
    return {
      ok: true,
      data: { reference, receiptNo: (row.receipt_no as string | null) ?? null, method: input.method, studentName: input.student_name, monthLabel, amount: `${input.amount.toFixed(2)} USD`, late: isLate, receiptUrl: receiptLink(reference) },
      message: t(isLate ? "Payment recorded as late: {name} · {month} · receipt {receipt}." : "Payment recorded: {name} · {month} · receipt {receipt}.", {
        name: input.student_name,
        month: monthLabel,
        receipt: no,
      }),
    };
  });
}
