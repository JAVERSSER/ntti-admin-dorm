import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMonth, monthOptions, sanitizeSearch } from "@/lib/format";
import { formatUsd, monthlyFee } from "@/lib/money";
import { categoryLabel, categoryValues, isBuiltinCategory } from "@/lib/expense-categories";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/filter-bar";
import { SortableTable } from "@/components/ui/sortable-table";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorNotice } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { MonthSelect } from "../payments/month-select";
import { ExpenseFormButton } from "./expense-form";
import { deleteExpense } from "./actions";
import type { DormExpense } from "@/lib/types";
import { getT } from "@/i18n/server";
import { getPayMonth } from "@/lib/pay-month";
import { fetchAll } from "@/lib/fetch-all";
import { monthlySummary, type SummaryPayment, type SummaryResident } from "@/lib/monthly-summary";
import { cn } from "@/components/ui/cn";
import { SummaryTable } from "./summary-table";

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const sp = await searchParams;
  const months = monthOptions(24);
  // "This month" from the payment schedule, the same month Overview and Payments open on.
  const payMonth = await getPayMonth().then((m) => (months.some((o) => o.value === m) ? m : months[0].value));
  const monthParam = one(sp.month) || payMonth;
  const month = monthParam === "all" || months.some((m) => m.value === monthParam) ? monthParam : payMonth;
  const category = one(sp.category);
  const q = sanitizeSearch(one(sp.q));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Phnom_Penh" }).format(new Date());

  const supabase = await createClient();
  const t = await getT();
  let list = supabase.from("dorm_expenses").select("*");
  if (month !== "all") list = list.eq("for_month", `${month}-01`);
  if (category && category.length <= 60) list = list.eq("category", category);
  if (q) list = list.or(`title.ilike.%${q}%,note.ilike.%${q}%,payee_name.ilike.%${q}%`);

  const [listRes, fee, allExpensesRes, allPaymentsRes, residentsRes] = await Promise.all([
    list.order("spent_on", { ascending: false }).order("created_at", { ascending: false }).limit(2000),
    monthlyFee(supabase),
    // Every month, for the monthly summary (not affected by the filters).
    // Also gives the categories typed on earlier expenses, for the form and the filter.
    fetchAll<Pick<DormExpense, "id" | "for_month" | "amount" | "category">>((from, to) =>
      supabase.from("dorm_expenses").select("id, for_month, amount, category").order("id").range(from, to),
    ),
    // Every status: a pending payment means "not unpaid", like on the Residents page.
    fetchAll<SummaryPayment>((from, to) =>
      supabase.from("payment_submissions").select("id, for_month, room, student_name, status, created_at, amount").order("id").range(from, to),
    ),
    fetchAll<SummaryResident>((from, to) =>
      supabase.from("dorm_residents").select("id, room, full_name, is_active, created_at").eq("is_active", true).order("id").range(from, to),
    ),
  ]);
  const rows = (listRes.data ?? []) as DormExpense[];
  const periodLabel = month === "all" ? t("All months") : t.date(formatMonth(`${month}-01`));
  const filtered = Boolean(q || category);

  // Residents, due, paid / not paid, collected, spent and remaining for each month, newest first, plus all months.
  const { months: summary, total: summaryTotal } = monthlySummary(allExpensesRes.data, allPaymentsRes.data, residentsRes.data, fee);
  const monthHref = (m: string) => {
    const p = new URLSearchParams();
    if (m !== payMonth) p.set("month", m);
    if (category) p.set("category", category);
    if (q) p.set("q", one(sp.q));
    const qs = p.toString();
    return qs ? `/expenses?${qs}` : "/expenses";
  };

  // Built-in categories plus the ones typed by hand on any expense; shown translated when built in.
  const categories = categoryValues((allExpensesRes.data ?? []).map((e) => e.category));
  const label = (c: string) => (isBuiltinCategory(c) ? t(categoryLabel(c)) : c);
  const addButton = <ExpenseFormButton categories={categories} months={months} defaultMonth={month === "all" ? payMonth : month} today={today} />;

  return (
    <>
      <PageHeader
        title={t("Expenses")}
        back={{ href: "/overview", label: t("Overview") }}
        description={t("Money spent on the dormitory · {period}", { period: periodLabel })}
        actions={
          <div className="flex flex-wrap gap-2">
            {/* Whole workbook, every month: Monthly summary, Total (month × category), one sheet per month. */}
            <a href="/expenses/export-excel" download className={buttonClasses("secondary")}>
              <FileSpreadsheet className="h-4 w-4" aria-hidden />
              {t("Export Excel")}
            </a>
          </div>
        }
      />
      {listRes.error && <ErrorNotice message={listRes.error.message} />}

      {summary.length > 0 && (
        <Card className="mb-6">
          <div className="px-4 pt-4">
            <p className="text-sm font-semibold text-slate-900">{t("Monthly summary")}</p>
            <p className="text-xs text-slate-500">{t("Total due, students paid and not paid, still owed, spent and remaining each month, and for all months")}</p>
          </div>
          {/* About 6 months tall; older months scroll inside. Header and the All months row stay in view. Headers sort. */}
          <SummaryTable
            maxHeight={fee ? "max-h-[28.5rem]" : "max-h-[22.5rem]"}
            columns={[
              { label: t("Month") },
              { label: t("Total due"), className: "text-right" },
              { label: t("Students paid"), className: "text-right" },
              { label: t("Students not paid"), className: "text-right" },
              { label: t("Collected"), className: "text-right" },
              { label: t("Still owed"), className: "text-right" },
              { label: t("Spent"), className: "text-right" },
              { label: t("Remaining"), className: "text-right" },
            ]}
            rows={summary.map((r) => ({
              key: r.month,
              className: r.month === month ? "bg-blue-50/60" : undefined,
              values: [r.month, r.due, r.paidCount, r.notPaidCount, r.collected, r.owed, r.spent, r.remaining],
              cellClassNames: [
                undefined,
                "tabular-nums",
                "tabular-nums",
                cn("tabular-nums", r.notPaidCount > 0 && "text-amber-600"),
                "tabular-nums",
                cn("tabular-nums", r.owed > 0 && "text-amber-600"),
                "tabular-nums",
                cn("font-semibold tabular-nums", r.remaining < 0 ? "text-red-600" : "text-slate-900"),
              ],
              cells: [
                <Link key="m" href={monthHref(r.month)} className="font-medium text-slate-900 hover:underline">
                  {t.date(formatMonth(`${r.month}-01`))}
                </Link>,
                <span key="d">
                  {fee ? formatUsd(r.due) : "—"}
                  {fee ? <span className="block text-xs font-normal text-slate-400">{r.residents} × {formatUsd(fee)}</span> : null}
                </span>,
                r.paidCount,
                r.notPaidCount,
                formatUsd(r.collected),
                fee ? formatUsd(r.owed) : "—",
                formatUsd(r.spent),
                formatUsd(r.remaining),
              ],
            }))}
            // Solid slate-50 under the row, so the highlight (see-through in dark mode) never shows rows scrolling behind.
            footer={
                <tfoot className="sticky bottom-0 z-10 bg-slate-50 shadow-[0_-1px_0_0_var(--color-slate-200)]">
                  <tr className={`font-semibold ${month === "all" ? "bg-blue-50/60" : ""}`}>
                    <td className="truncate px-3 py-3">
                      <Link href={monthHref("all")} className="text-slate-900 hover:underline">
                        {t("All months")}
                      </Link>
                    </td>
                    <td className="truncate px-3 py-3 text-right tabular-nums text-slate-900">{fee ? formatUsd(summaryTotal.due) : "—"}</td>
                    {/* Student counts are per month: adding them up across months means nothing, so no total. */}
                    <td className="truncate px-3 py-3 text-right text-slate-400">—</td>
                    <td className="truncate px-3 py-3 text-right text-slate-400">—</td>
                    <td className="truncate px-3 py-3 text-right tabular-nums text-slate-900">{formatUsd(summaryTotal.collected)}</td>
                    <td className="truncate px-3 py-3 text-right tabular-nums text-slate-900">{fee ? formatUsd(summaryTotal.owed) : "—"}</td>
                    <td className="truncate px-3 py-3 text-right tabular-nums text-slate-900">{formatUsd(summaryTotal.spent)}</td>
                    <td className={`truncate px-3 py-3 text-right tabular-nums ${summaryTotal.remaining < 0 ? "text-red-600" : "text-slate-900"}`}>{formatUsd(summaryTotal.remaining)}</td>
                  </tr>
                </tfoot>
            }
          />
        </Card>
      )}

      <Card>
        <FilterBar
          searchPlaceholder={t("Search expense, name or note…")}
          actions={addButton}
          filters={[{ name: "category", label: t("Category"), options: categories.map((c) => ({ value: c, label: label(c) })) }]}
        >
          <MonthSelect value={month} options={months} />
        </FilterBar>
        {rows.length === 0 ? (
          <EmptyState
            title={t("No expenses")}
            description={filtered ? t("Try another category or month, or clear the filters.") : t("Nothing spent for {period} yet.", { period: periodLabel })}
          />
        ) : (
          <SortableTable
            columns={[
              // Shares of the box (not fixed sizes), so the list fits the card like the Monthly summary; only the buttons keep a set width.
              { label: t("No."), width: "4rem", rowNumber: true, cellClassName: "tabular-nums text-slate-500" },
              { label: t("Name"), sortable: true, width: "20%" },
              { label: t("Category"), sortable: true, width: "17%" },
              { label: t("Remark"), sortable: true },
              { label: t("Amount"), sortable: true, width: "13%", className: "text-right", cellClassName: "font-semibold tabular-nums text-slate-900" },
              { label: t("Action"), width: "10rem", noClip: true, className: "text-right" },
            ]}
            rows={rows.map((r) => ({
              key: r.id,
              values: [null, r.payee_name ?? "", label(r.category), r.title, Number(r.amount)],
              cells: [
                null, // No.: filled in by the table
                // Who was paid (optional).
                r.payee_name ? (
                  <span key="n" className="text-slate-900">{r.payee_name}</span>
                ) : (
                  <span key="n" className="text-slate-400">—</span>
                ),
                <Badge key="c" tone={r.category === "equipment" ? "purple" : r.category === "security" ? "blue" : r.category === "cleaning" ? "green" : "gray"}>
                  {label(r.category)}
                </Badge>,
                // Remark: what it was for, with the note and the date under it.
                <div key="t" className="min-w-0">
                  <p className="truncate text-slate-900">{r.title}</p>
                  <p className="truncate text-xs text-slate-500">{[r.note, t.date(formatDate(r.spent_on))].filter(Boolean).join(" · ")}</p>
                </div>,
                formatUsd(Number(r.amount)),
                <div key="a" className="flex justify-end gap-1">
                  <ExpenseFormButton expense={r} categories={categories} months={months} defaultMonth={month} today={today} />
                  <ConfirmAction
                    action={deleteExpense.bind(null, r.id)}
                    title={t("Delete this expense?")}
                    description={t("{name} · {amount}. This cannot be undone.", { name: r.title, amount: formatUsd(Number(r.amount)) })}
                    confirmLabel={t("Delete")}
                    confirmVariant="danger"
                    variant="ghost"
                  >
                    {t("Delete")}
                  </ConfirmAction>
                </div>,
              ],
            }))}
          />
        )}
      </Card>
    </>
  );
}
