"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, runAction } from "@/lib/actions";
import { z } from "zod";
import { reviewSchema } from "@/lib/validation";
import { nameKey } from "@/lib/match";
import type { ActionResult, SubmissionStatus } from "@/lib/types";

const MESSAGES: Record<SubmissionStatus, string> = {
  approved: "Payment approved.",
  rejected: "Payment rejected.",
  pending: "Payment moved back to pending.",
};

export async function reviewSubmission(id: string, status: SubmissionStatus, note: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const input = reviewSchema.parse({ id, status, admin_note: note });
    const supabase = await createClient();

    // ABA PayWay payments are confirmed by the bank. Only one where PayWay received a
    // different amount from the fee (saved as pending) is decided by hand, once: approve or reject.
    const { data: row, error: readError } = await supabase
      .from("payment_submissions")
      .select("payway_tran_id, status, admin_note")
      .eq("id", input.id)
      .maybeSingle();
    if (readError) return { ok: false, error: dbErrorMessage(readError) };
    if (!row) return { ok: false, error: "Payment not found." };
    const isPayway = !!row.payway_tran_id;
    if (isPayway && (row.status !== "pending" || input.status === "pending")) {
      return { ok: false, error: "Payments confirmed by ABA PayWay cannot be changed." };
    }

    const pending = input.status === "pending";
    let update = supabase
      .from("payment_submissions")
      .update({
        status: input.status,
        // Keep PayWay's note (amount received, APV) and add the decision after it.
        admin_note: isPayway
          ? [row.admin_note, input.status === "approved" ? "Approved by the office" : `Rejected: ${input.admin_note}`].filter(Boolean).join(" · ").slice(0, 500)
          : input.admin_note,
        reviewed_by: pending ? null : admin.id,
        reviewed_at: pending ? null : new Date().toISOString(),
      })
      .eq("id", input.id);
    // Still pending at the moment of writing, so two admins cannot decide it differently.
    if (isPayway) update = update.eq("status", "pending");
    const { data: changed, error } = await update.select("id");
    if (error) return { ok: false, error: dbErrorMessage(error) };
    if (!changed?.length) return { ok: false, error: "This payment was already decided. Refresh the page." };
    revalidatePath("/payments");
    revalidatePath("/residents");
    revalidatePath("/overview");
    return { ok: true, message: MESSAGES[input.status] };
  });
}

/**
 * Paid twice: reject one of a student's payments for a month and keep the other. This is the only way
 * to reject an approved ABA PayWay payment, and only while another approved payment for the same
 * student (room + name) and month exists, so the student always stays paid.
 */
export async function rejectExtraPayment(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const paymentId = z.uuid().parse(id);
    const supabase = await createClient();

    const { data: row, error: readError } = await supabase
      .from("payment_submissions")
      .select("id, room, student_name, for_month, status, admin_note, reviewed_by, reviewed_at")
      .eq("id", paymentId)
      .maybeSingle();
    if (readError) return { ok: false, error: dbErrorMessage(readError) };
    if (!row) return { ok: false, error: "Payment not found." };
    if (row.status === "rejected") return { ok: false, error: "This payment was already decided. Refresh the page." };

    const findKept = async () => {
      const { data, error } = await supabase
        .from("payment_submissions")
        .select("reference, student_name")
        .eq("status", "approved")
        .eq("for_month", row.for_month)
        .ilike("room", (row.room as string).trim().replace(/[\\%_]/g, (c) => `\\${c}`))
        .neq("id", row.id)
        .limit(1000);
      const key = nameKey(row.student_name as string);
      return { error, kept: data?.find((r) => nameKey(r.student_name as string) === key) };
    };

    const before = await findKept();
    if (before.error) return { ok: false, error: dbErrorMessage(before.error) };
    if (!before.kept) return { ok: false, error: NO_OTHER_PAYMENT };

    const { data: changed, error } = await supabase
      .from("payment_submissions")
      .update({
        status: "rejected",
        // Keep the old note (amount received, APV) and say which payment counts.
        admin_note: [(row.admin_note as string | null)?.slice(0, 400), `Rejected: paid twice, kept payment ${before.kept.reference}`].filter(Boolean).join(" · "),
        reviewed_by: admin.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .eq("status", row.status)
      .select("id");
    if (error) return { ok: false, error: dbErrorMessage(error) };
    if (!changed?.length) return { ok: false, error: "This payment was already decided. Refresh the page." };

    // Two admins may reject one each at the same moment: if no approved payment is left, undo this one.
    const after = await findKept();
    if (!after.kept) {
      const undone = await supabase
        .from("payment_submissions")
        .update({ status: row.status, admin_note: row.admin_note, reviewed_by: row.reviewed_by, reviewed_at: row.reviewed_at })
        .eq("id", row.id)
        .eq("status", "rejected");
      if (undone.error) return { ok: false, error: dbErrorMessage(undone.error) };
      return { ok: false, error: after.error ? dbErrorMessage(after.error) : NO_OTHER_PAYMENT };
    }

    revalidatePath("/payments");
    revalidatePath("/residents");
    revalidatePath("/overview");
    return { ok: true, message: "Extra payment rejected. The other one is kept." };
  });
}

const NO_OTHER_PAYMENT = "This is the only approved payment for this resident and month, so it cannot be rejected as extra. Refresh the page.";

const deleteSchema = z.object({
  id: z.uuid(),
  reason: z.string().trim().min(5, "Give a reason of at least 5 characters.").max(500),
});

/**
 * Permanently delete a REJECTED payment and its screenshot (test uploads, spam, duplicates).
 * The reason is saved in admin_note first, so the copy the audit trigger keeps says why.
 * The database also only allows deleting rejected payments (payment_submissions_delete policy).
 */
export async function deleteRejectedPayment(id: string, reason?: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const input = deleteSchema.parse({ id, reason: reason ?? "" });
    const supabase = await createClient();

    const { data: row, error: readError } = await supabase
      .from("payment_submissions")
      .select("id, status, slip_path")
      .eq("id", input.id)
      .maybeSingle();
    if (readError) return { ok: false, error: dbErrorMessage(readError) };
    if (!row) return { ok: false, error: "Payment not found." };
    if (row.status !== "rejected") return { ok: false, error: "Only rejected payments can be deleted." };

    const noted = await supabase
      .from("payment_submissions")
      .update({ admin_note: `Deleted: ${input.reason}`, reviewed_by: admin.id, reviewed_at: new Date().toISOString() })
      .eq("id", input.id)
      .eq("status", "rejected");
    if (noted.error) return { ok: false, error: dbErrorMessage(noted.error) };

    const { data: deleted, error } = await supabase
      .from("payment_submissions")
      .delete()
      .eq("id", input.id)
      .eq("status", "rejected")
      .select("id");
    if (error) return { ok: false, error: dbErrorMessage(error) };
    if (!deleted?.length) return { ok: false, error: "Only rejected payments can be deleted." };

    // The record is gone; a screenshot left behind is only wasted space, so don't fail the action for it.
    if (row.slip_path) {
      const removed = await supabase.storage.from("payment-slips").remove([row.slip_path as string]);
      if (removed.error) console.error("[payments] screenshot not removed", row.slip_path, removed.error.message);
    }

    revalidatePath("/payments");
    revalidatePath("/residents");
    revalidatePath("/overview");
    return { ok: true, message: "Payment deleted." };
  });
}
