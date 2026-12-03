import "server-only";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { getPayMonth, isPickableMonth } from "@/lib/pay-month";
import { matchPayments, nameKey, type PayState, type SubmissionLite } from "@/lib/match";
import { monthlyFee } from "@/lib/money";
import type { DormResident } from "@/lib/types";

/** Who counts as not paid: the same as the "Unpaid" card on the Residents page (no payment, or rejected). */
const NOT_PAID: PayState[] = ["unpaid", "rejected"];

const same = (value: string | null, filter: string) => (value ?? "").trim().toLowerCase() === filter.trim().toLowerCase();

export interface UnpaidList {
  /** YYYY-MM */
  month: string;
  /** Not-paid residents, room by room (rooms in natural order), then by name. */
  rows: (DormResident & { rejected: boolean; state: PayState })[];
  fee: number | null;
}

/**
 * Residents who have not paid for a month, with the Residents page's month and filters
 * (month, room, school, grade, degree, major, q). Shared by the PDF and the Excel export.
 * With `all`, every active resident is listed (paid or not), each with their pay state.
 */
export async function loadUnpaid(sp: URLSearchParams, opts: { all?: boolean } = {}): Promise<{ error: string } | UnpaidList> {
  const monthParam = sp.get("month") ?? "";
  const payMonth = await getPayMonth();
  const month = isPickableMonth(monthParam) ? monthParam : payMonth;
  const room = sp.get("room") ?? "";
  const school = sp.get("school") ?? "";
  const grade = sp.get("grade") ?? "";
  const degree = sp.get("degree") ?? "";
  const major = sp.get("major") ?? "";
  const q = nameKey(sp.get("q") ?? "");

  const supabase = await createClient();
  const [residentsRes, subsRes, fee] = await Promise.all([
    fetchAll<DormResident>(() => supabase.from("dorm_residents").select("*").eq("is_active", true).order("room").order("full_name").order("id")),
    fetchAll<SubmissionLite>(() =>
      supabase.from("payment_submissions").select("id, room, student_name, status, created_at, amount").eq("for_month", `${month}-01`).order("id"),
    ),
    monthlyFee(supabase),
  ]);
  const error = residentsRes.error ?? subsRes.error;
  if (error) return { error: error.message };

  // Match against every resident, so a payment is never credited to the wrong person because of a filter.
  const { result } = matchPayments(residentsRes.data, subsRes.data);

  const rows = residentsRes.data
    .filter((r) => {
      if (!opts.all && !NOT_PAID.includes(result.get(r.id)?.state ?? "unpaid")) return false;
      if (room && r.room !== room) return false;
      if (school && !same(r.institution, school)) return false;
      if (grade && !same(r.grade, grade)) return false;
      if (degree && !same(r.degree, degree)) return false;
      if (major && !same(r.major, major)) return false;
      if (q && !nameKey(r.full_name).includes(q)) return false;
      return true;
    })
    .sort((a, b) => a.room.localeCompare(b.room, "en", { numeric: true }) || a.full_name.localeCompare(b.full_name, "km"))
    .map((r) => {
      const state = result.get(r.id)?.state ?? "unpaid";
      return { ...r, state, rejected: state === "rejected" };
    });

  return { month, rows, fee };
}
