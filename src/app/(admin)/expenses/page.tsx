import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMonth, monthOptions, sanitizeSearch } from "@/lib/format";
import { formatUsd, monthlyFee } from "@/lib/money";
import { EXPENSE_CATEGORIES } from "@/lib/validation";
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
import { TBody, Td, Th, Tr } from "@/components/ui/table";

const CATEGORY_LABEL = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.value, c.label])) as Record<string, string>;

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
  if (EXPENSE_CATEGORIES.some((c) => c.value === category)) list = list.eq("category", category);
  if (q) list = list.or(`title.ilike.%${q}%,note.ilike.%${q}%`);

  const [listRes, fee, allExpensesRes, allPaymentsRes, residentsRes] = await Promise.all([
    list.order("spent_on", { ascending: false }).order("created_at", { ascending: false }).limit(2000),
    monthlyFee(supabase),
    // Every month, for the monthly summary (not affected by the filters).
    fetchAll<Pick<DormExpense, "id" | "for_month" | "amount">>((from, to) =>
      supabase.from("dorm_expenses").select("id, for_month, amount").order("id").range(from, to),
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
            <ExpenseFormButton months={months} defaultMonth={month === "all" ? payMonth : month} today={today} />
          </div>
        }
      />
      {listRes.error && <ErrorNotice message={listRes.error.message} />}

      {summary.length > 0 && (
        <Card className="mb-6">
          <div className="px-4 pt-4">
            <p className="text-sm font-semibold text-slate-900">{t("Monthly summary")}</p>
            <p className="text-xs text-slate-500">{t("Total due, students paid and not paid, spent and remaining each month, and for all months")}</p>
          </div>
          {/* About 6 months tall; older months scroll inside. Header and the All months row stay in view. */}
          <div className={`mt-3 overflow-auto ${fee ? "max-h-[28.5rem]" : "max-h-[22.5rem]"}`}>
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr>
                  <Th>{t("Month")}</Th>
                  <Th className="text-right">{t("Total due")}</Th>
                  <Th className="text-right">{t("Students paid")}</Th>
                  <Th className="text-right">{t("Students not paid")}</Th>
                  <Th className="text-right">{t("Collected")}</Th>
                  <Th className="text-right">{t("Spent")}</Th>
                  <Th className="text-right">{t("Remaining")}</Th>
                </tr>
              </thead>
              <TBody>
                {summary.map((r) => (
                  <Tr key={r.month} className={r.month === month ? "bg-blue-50/60" : undefined}>
                    <Td>
                      <Link href={monthHref(r.month)} className="font-medium text-slate-900 hover:underline">
                        {t.date(formatMonth(`${r.month}-01`))}
                      </Link>
                    </Td>
                    <Td className="text-right tabular-nums">
                      {fee ? formatUsd(r.due) : "—"}
                      {fee ? <span className="block text-xs font-normal text-slate-400">{r.residents} × {formatUsd(fee)}</span> : null}
                    </Td>
                    <Td className="text-right tabular-nums">{r.paidCount}</Td>
                    <Td className={`text-right tabular-nums ${r.notPaidCount > 0 ? "text-amber-600" : ""}`}>{r.notPaidCount}</Td>
                    <Td className="text-right tabular-nums">{formatUsd(r.collected)}</Td>
                    <Td className="text-right tabular-nums">{formatUsd(r.spent)}</Td>
                    <Td className={`text-right font-semibold tabular-nums ${r.remaining < 0 ? "text-red-600" : "text-slate-900"}`}>{formatUsd(r.remaining)}</Td>
                  </Tr>
                ))}
              </TBody>
              {/* Solid slate-50 under the row, so the highlight (see-through in dark mode) never shows rows scrolling behind. */}
              <tfoot className="sticky bottom-0 z-10 bg-slate-50 shadow-[0_-1px_0_0_var(--color-slate-200)]">
                <tr className={`font-semibold ${month === "all" ? "bg-blue-50/60" : ""}`}>
                  <Td>
                    <Link href={monthHref("all")} className="text-slate-900 hover:underline">
                      {t("All months")}
                    </Link>
                  </Td>
                  <Td className="text-right tabular-nums text-slate-900">{fee ? formatUsd(summaryTotal.due) : "—"}</Td>
                  <Td className="text-right tabular-nums text-slate-900">{summaryTotal.paidCount}</Td>
                  <Td className="text-right tabular-nums text-slate-900">{summaryTotal.notPaidCount}</Td>
                  <Td className="text-right tabular-nums text-slate-900">{formatUsd(summaryTotal.collected)}</Td>
                  <Td className="text-right tabular-nums text-slate-900">{formatUsd(summaryTotal.spent)}</Td>
                  <Td className={`text-right tabular-nums ${summaryTotal.remaining < 0 ? "text-red-600" : "text-slate-900"}`}>{formatUsd(summaryTotal.remaining)}</Td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      <Card>
        <FilterBar
          searchPlaceholder={t("Search expense or note…")}
          filters={[{ name: "category", label: t("Category"), options: EXPENSE_CATEGORIES.map((c) => ({ value: c.value, label: t(c.label) })) }]}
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
              { label: t("Date"), sortable: true, width: "8rem" },
              { label: t("Category"), sortable: true, width: "11rem" },
              { label: t("Expense"), sortable: true },
              { label: t("Amount"), sortable: true, width: "8rem", className: "text-right", cellClassName: "font-semibold tabular-nums text-slate-900" },
              { label: t("Actions"), width: "11rem", noClip: true, className: "text-right" },
            ]}
            rows={rows.map((r) => ({
              key: r.id,
              values: [r.spent_on, CATEGORY_LABEL[r.category], r.title, Number(r.amount)],
              cells: [
                t.date(formatDate(r.spent_on)),
                <Badge key="c" tone={r.category === "equipment" ? "purple" : r.category === "security" ? "blue" : r.category === "cleaning" ? "green" : "gray"}>
                  {t(CATEGORY_LABEL[r.category] ?? r.category)}
                </Badge>,
                <div key="t" className="min-w-0">
                  <p className="truncate text-slate-900">{r.title}</p>
                  {r.note && <p className="truncate text-xs text-slate-500">{r.note}</p>}
                </div>,
                formatUsd(Number(r.amount)),
                <div key="a" className="flex justify-end gap-1">
                  <ExpenseFormButton expense={r} months={months} defaultMonth={month} today={today} />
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
