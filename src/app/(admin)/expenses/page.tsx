import { FileSpreadsheet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMonth, sanitizeSearch } from "@/lib/format";
import { formatUsd } from "@/lib/money";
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
import { getPayMonth, isPickableMonth } from "@/lib/pay-month";
import { fetchAll } from "@/lib/fetch-all";

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const sp = await searchParams;
  const supabase = await createClient();
  // Started now, before the month is known: every expense (small columns only), for the categories in the form and
  // the filter, and for the totals per month and for all months.
  const allExpenses = fetchAll<Pick<DormExpense, "category" | "amount" | "for_month" | "title" | "note" | "payee_name">>((from, to) =>
    supabase.from("dorm_expenses").select("id, category, amount, for_month, title, note, payee_name").order("id").range(from, to),
  );
  const tPromise = getT();

  // "This month" from the payment schedule, the same month Overview and Payments open on.
  const payMonth = await getPayMonth();
  const monthParam = one(sp.month) || payMonth;
  const month = monthParam === "all" || isPickableMonth(monthParam) ? monthParam : payMonth;
  const category = one(sp.category);
  const q = sanitizeSearch(one(sp.q));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Phnom_Penh" }).format(new Date());

  let list = supabase.from("dorm_expenses").select("*");
  if (month !== "all") list = list.eq("for_month", `${month}-01`);
  if (category && category.length <= 60) list = list.eq("category", category);
  if (q) list = list.or(`title.ilike.%${q}%,note.ilike.%${q}%,payee_name.ilike.%${q}%`);

  const [listRes, allExpensesRes, t] = await Promise.all([
    list.order("spent_on", { ascending: false }).order("created_at", { ascending: false }).limit(2000),
    allExpenses,
    tPromise,
  ]);
  const rows = (listRes.data ?? []) as DormExpense[];
  const periodLabel = month === "all" ? t("All months") : t.date(formatMonth(`${month}-01`));
  const filtered = Boolean(q || category);

  // Totals, with the same category and search filters as the list (case-insensitive like the ilike search).
  const needle = q.toLowerCase();
  const matching = (allExpensesRes.data ?? []).filter(
    (e) =>
      (!category || e.category === category) &&
      (!needle || [e.title, e.note, e.payee_name].some((v) => v?.toLowerCase().includes(needle))),
  );
  const sum = (list: typeof matching) => list.reduce((total, e) => total + Number(e.amount), 0);
  // Totals under the Amount column, like the Excel "Monthly summary": one line per month (newest first), then all months.
  const byMonth = new Map<string, number>();
  for (const e of matching) {
    const m = e.for_month.slice(0, 7);
    byMonth.set(m, (byMonth.get(m) ?? 0) + Number(e.amount));
  }
  const monthLines = [...byMonth]
    .filter(([m]) => month === "all" || m === month)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([m, total]) => ({ key: m, label: t("Total · {period}", { period: t.date(formatMonth(`${m}-01`)) }), value: formatUsd(total) }));
  // The all-months total only shows with "All months" picked; a single month shows just its own total.
  const footer =
    month === "all"
      ? [...monthLines, { key: "all", label: t("Total · All months"), value: formatUsd(sum(matching)), strong: true }]
      : monthLines.map((l) => ({ ...l, strong: true }));

  // Built-in categories plus the ones typed by hand on any expense; shown translated when built in.
  const categories = categoryValues((allExpensesRes.data ?? []).map((e) => e.category));
  const label = (c: string) => (isBuiltinCategory(c) ? t(categoryLabel(c)) : c);
  const addButton = <ExpenseFormButton categories={categories} defaultMonth={month === "all" ? payMonth : month} today={today} />;

  return (
    <>
      <PageHeader
        title={t("Expenses")}
        back={{ href: "/overview", label: t("Overview") }}
        description={t("Money spent on the dormitory · {period}", { period: periodLabel })}
        actions={
          // Whole workbook, every month: Monthly summary sheet, Total (month × category), one sheet per month.
          <a href="/expenses/export-excel" download className={buttonClasses("secondary")}>
            <FileSpreadsheet className="h-4 w-4" aria-hidden />
            {t("Export Excel")}
          </a>
        }
      />
      {listRes.error && <ErrorNotice message={listRes.error.message} />}


      <Card>
        <FilterBar
          searchPlaceholder={t("Search expense, name or note…")}
          actions={addButton}
          filters={[{ name: "category", label: t("Category"), options: categories.map((c) => ({ value: c, label: label(c) })) }]}
        >
          <MonthSelect value={month} />
        </FilterBar>
        {rows.length === 0 ? (
          <EmptyState
            title={t("No expenses")}
            description={filtered ? t("Try another category or month, or clear the filters.") : t("Nothing spent for {period} yet.", { period: periodLabel })}
          />
        ) : (
          <SortableTable
            footer={footer}
            footerColumn={4}
            columns={[
              // Shares of the box (not fixed sizes), so the list fits the card; only the buttons keep a set width.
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
                  <ExpenseFormButton expense={r} categories={categories} defaultMonth={month} today={today} />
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
