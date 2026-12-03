import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { ExcelJS, xlsxResponse } from "@/lib/xlsx";
import { addMonthlySummarySheet, addYearlySummarySheet } from "@/lib/expense-sheets";
import { monthlyFee } from "@/lib/money";
import { getPayMonth } from "@/lib/pay-month";
import type { SummaryPayment, SummaryResident } from "@/lib/monthly-summary";
import type { DormExpense } from "@/lib/types";

export const runtime = "nodejs";

/**
 * Download the Monthly summary page as Excel, for the year shown there.
 * ?year=YYYY: that year's months (oldest first) with the year's total.
 * ?year=all: a "By year" sheet (one row per year) and a "Monthly summary" sheet with every month.
 * No year, or a year with no payments or expenses: this month's year, like the page.
 */
export async function GET(request: NextRequest) {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const param = request.nextUrl.searchParams.get("year") ?? "";

  const supabase = await createClient();
  const [expensesRes, paymentsRes, residentsRes, fee] = await Promise.all([
    fetchAll<Pick<DormExpense, "id" | "for_month" | "amount">>(() =>
      supabase.from("dorm_expenses").select("id, for_month, amount").order("id"),
    ),
    fetchAll<SummaryPayment>(() =>
      supabase.from("payment_submissions").select("id, for_month, room, student_name, status, created_at, amount").order("id"),
    ),
    fetchAll<SummaryResident>(() =>
      supabase.from("dorm_residents").select("id, room, full_name, is_active, created_at").eq("is_active", true).order("id"),
    ),
    monthlyFee(supabase),
  ]);
  const failed = expensesRes.error ?? paymentsRes.error ?? residentsRes.error;
  if (failed) return NextResponse.json({ error: failed.message }, { status: 500 });

  // Like the page: a year with no payments or expenses (or no valid year) falls back to this month's year.
  const years = new Set([...expensesRes.data, ...paymentsRes.data].map((r) => r.for_month.slice(0, 4)));
  const year = param === "all" || years.has(param) ? param : (await getPayMonth()).slice(0, 4);

  // In the admin's language (Khmer or English), like the page.
  const t = await getT();
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  if (year === "all") {
    addYearlySummarySheet(wb, expensesRes.data, paymentsRes.data, residentsRes.data, fee, t);
    addMonthlySummarySheet(wb, expensesRes.data, paymentsRes.data, residentsRes.data, fee, t);
    return xlsxResponse(wb, "monthly-summary-all-years.xlsx");
  }
  addMonthlySummarySheet(wb, expensesRes.data, paymentsRes.data, residentsRes.data, fee, t, { name: t("Monthly summary {year}", { year: t.digits(year) }), year });
  return xlsxResponse(wb, `monthly-summary-${year}.xlsx`);
}
