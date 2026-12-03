import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { ExcelJS, xlsxResponse } from "@/lib/xlsx";
import { addExpenseSheets, addMonthlySummarySheet } from "@/lib/expense-sheets";
import { monthlyFee } from "@/lib/money";
import type { SummaryPayment, SummaryResident } from "@/lib/monthly-summary";
import type { DormExpense } from "@/lib/types";

export const runtime = "nodejs";

/**
 * Download every expense as an Excel workbook: a "Monthly summary" sheet (received, expenses, balance),
 * a "Total" sheet (month × category), then one sheet per month (oldest first).
 */
export async function GET() {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const [{ data, error }, paymentsRes, residentsRes, fee] = await Promise.all([
    fetchAll<DormExpense>(() =>
      supabase.from("dorm_expenses").select("*").order("for_month").order("spent_on").order("created_at").order("id"),
    ),
    fetchAll<SummaryPayment>(() =>
      supabase.from("payment_submissions").select("id, for_month, room, student_name, status, created_at, amount").order("id"),
    ),
    fetchAll<SummaryResident>(() => supabase.from("dorm_residents").select("id, room, full_name, is_active, created_at").eq("is_active", true).order("id")),
    monthlyFee(supabase),
  ]);
  const failed = error ?? paymentsRes.error ?? residentsRes.error;
  if (failed) return NextResponse.json({ error: failed.message }, { status: 500 });

  // In the admin's language (Khmer or English), like the pages.
  const t = await getT();
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  addMonthlySummarySheet(wb, data, paymentsRes.data, residentsRes.data, fee, t);
  addExpenseSheets(wb, data, t);
  return xlsxResponse(wb, "expenses-all-months.xlsx");
}
