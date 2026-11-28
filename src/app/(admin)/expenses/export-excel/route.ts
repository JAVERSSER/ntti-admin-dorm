import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { ExcelJS, xlsxResponse } from "@/lib/xlsx";
import { addExpenseSheets } from "@/lib/expense-sheets";
import type { DormExpense } from "@/lib/types";

export const runtime = "nodejs";

/** Download every expense as an Excel workbook: a "Total" sheet, then one sheet per month (oldest first). */
export async function GET() {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await fetchAll<DormExpense>(() =>
    supabase.from("dorm_expenses").select("*").order("for_month").order("spent_on").order("created_at").order("id"),
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  addExpenseSheets(wb, data);
  return xlsxResponse(wb, "expenses-all-months.xlsx");
}
