import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { currentMonth, formatDateTime, monthOptions, sanitizeSearch } from "@/lib/format";
import { toCsv } from "@/lib/csv";
import { EXPENSE_CATEGORIES } from "@/lib/validation";
import type { DormExpense } from "@/lib/types";

const CATEGORY_LABEL = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.value, c.label])) as Record<string, string>;

/** Download the expenses matching the page's filters (month, category, search) as CSV. */
export async function GET(req: NextRequest) {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const monthParam = sp.get("month") || currentMonth();
  const month = monthParam === "all" || monthOptions(24).some((m) => m.value === monthParam) ? monthParam : currentMonth();
  const category = sp.get("category") ?? "";
  const q = sanitizeSearch(sp.get("q"));

  const supabase = await createClient();
  const { data, error } = await fetchAll<DormExpense>(() => {
    let list = supabase.from("dorm_expenses").select("*");
    if (month !== "all") list = list.eq("for_month", `${month}-01`);
    if (EXPENSE_CATEGORIES.some((c) => c.value === category)) list = list.eq("category", category);
    if (q) list = list.or(`title.ilike.%${q}%,note.ilike.%${q}%`);
    return list.order("spent_on", { ascending: false }).order("created_at", { ascending: false }).order("id");
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data;
  const total = rows.reduce((sum, r) => sum + Number(r.amount), 0);

  const csv = toCsv([
    ["spent_on", "for_month", "category", "title", "amount_usd", "note", "created_at"],
    ...rows.map((r) => [
      r.spent_on,
      r.for_month.slice(0, 7),
      CATEGORY_LABEL[r.category] ?? r.category,
      r.title,
      Number(r.amount).toFixed(2),
      r.note,
      formatDateTime(r.created_at),
    ]),
    ["", "", "", "Total", total.toFixed(2), "", ""],
  ]);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="expenses-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
