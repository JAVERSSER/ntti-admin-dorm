import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { formatDateTime, sanitizeSearch } from "@/lib/format";
import { getPayMonth, isPickableMonth } from "@/lib/pay-month";
import { toCsv } from "@/lib/csv";
import { categoryLabel } from "@/lib/expense-categories";
import type { DormExpense } from "@/lib/types";


/** Download the expenses matching the page's filters (month, category, search) as CSV. */
export async function GET(req: NextRequest) {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  // No month (or a bad one) = the payment month, the same default as the Expenses page.
  const monthParam = sp.get("month") ?? "";
  const month = monthParam === "all" || isPickableMonth(monthParam) ? monthParam : await getPayMonth();
  const category = sp.get("category") ?? "";
  const q = sanitizeSearch(sp.get("q"));

  const supabase = await createClient();
  const { data, error } = await fetchAll<DormExpense>(() => {
    let list = supabase.from("dorm_expenses").select("*");
    if (month !== "all") list = list.eq("for_month", `${month}-01`);
    if (category && category.length <= 60) list = list.eq("category", category);
    if (q) list = list.or(`title.ilike.%${q}%,note.ilike.%${q}%,payee_name.ilike.%${q}%`);
    return list.order("spent_on", { ascending: false }).order("created_at", { ascending: false }).order("id");
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data;
  const total = rows.reduce((sum, r) => sum + Number(r.amount), 0);

  const csv = toCsv([
    ["spent_on", "for_month", "category", "title", "name", "amount_usd", "note", "created_at"],
    ...rows.map((r) => [
      r.spent_on,
      r.for_month.slice(0, 7),
      categoryLabel(r.category),
      r.title,
      r.payee_name ?? "",
      Number(r.amount).toFixed(2),
      r.note,
      formatDateTime(r.created_at),
    ]),
    ["", "", "", "", "Total", total.toFixed(2), "", ""],
  ]);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="expenses-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
