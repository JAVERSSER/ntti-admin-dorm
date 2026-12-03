import Link from "next/link";
import { Suspense } from "react";
import { FileSpreadsheet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatMonth } from "@/lib/format";
import { formatUsd, monthlyFee } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/components/ui/cn";
import type { DormExpense } from "@/lib/types";
import { getT } from "@/i18n/server";
import { getPayMonth } from "@/lib/pay-month";
import { fetchAll } from "@/lib/fetch-all";
import { monthlySummary, type MonthSummary, type SummaryPayment, type SummaryResident } from "@/lib/monthly-summary";
import type { T } from "@/i18n/core";
import { SummaryTable, type SummaryRow } from "./summary-table";
import { SummarySkeleton, summaryRowCount } from "./summary-skeleton";

type SummaryData = Promise<[
  { data: Pick<DormExpense, "id" | "for_month" | "amount" | "category">[] },
  { data: SummaryPayment[] },
  { data: SummaryResident[] },
  number | null,
]>;

/**
 * Its own menu page: residents, due, paid / not paid, collected, spent and remaining.
 * One year at a time (at most 12 rows, opens on this month's year), with the year's total at the foot.
 * "All years" shows one row per year instead of every month, with the all-time remaining at the foot.
 */
export default async function MonthlySummaryPage({ searchParams }: PageProps<"/summary">) {
  const sp = await searchParams;
  const supabase = await createClient();
  // The heavy part (every payment ever made): the header shows first, the table streams in.
  const summaryData: SummaryData = Promise.all([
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
    monthlyFee(supabase),
  ]);
  // Nothing else waits on it until the Suspense below; keep a failure from being reported as unhandled meanwhile.
  summaryData.catch(() => {});
  // "This month" from the payment schedule: highlighted, and its year is the one the page opens on.
  const [payMonth, t] = await Promise.all([getPayMonth(), getT()]);
  const yearParam = typeof sp.year === "string" ? sp.year : "";
  const year = yearParam === "all" || /^\d{4}$/.test(yearParam) ? yearParam : payMonth.slice(0, 4);

  return (
    <>
      <PageHeader
        title={t("Monthly summary")}
        description={t("Expected, paid and unpaid residents, received, unpaid amount, expenses and balance each month, by year")}
        actions={
          // The year shown below (or All years) as an Excel file.
          <a href={`/summary/export-excel?year=${year}`} download className={buttonClasses("secondary")}>
            <FileSpreadsheet className="h-4 w-4" aria-hidden />
            {t("Export Excel")}
          </a>
        }
      />
      <Suspense
        key={year}
        // As many rows as the year will likely have, with this month (newest, first) in blue.
        fallback={<SummarySkeleton rows={summaryRowCount(year, payMonth)} highlightFirst={year === payMonth.slice(0, 4)} />}
      >
        <YearSummary data={summaryData} year={year} payMonth={payMonth} t={t} />
      </Suspense>
    </>
  );
}

const yearHref = (y: string, payYear: string) => (y === payYear ? "/summary" : `/summary?year=${y}`);
/** A month opens its expenses on the Expenses page. */
const monthHref = (m: string, payMonth: string) => (m === payMonth ? "/expenses" : `/expenses?month=${m}`);

type Totals = Pick<MonthSummary, "due" | "collected" | "owed" | "spent" | "remaining">;
const add = (rows: Totals[]): Totals =>
  rows.reduce(
    (a, r) => ({ due: a.due + r.due, collected: a.collected + r.collected, owed: a.owed + r.owed, spent: a.spent + r.spent, remaining: a.remaining + r.remaining }),
    { due: 0, collected: 0, owed: 0, spent: 0, remaining: 0 },
  );

async function YearSummary({ data, year, payMonth, t }: { data: SummaryData; year: string; payMonth: string; t: T }) {
  const [allExpensesRes, allPaymentsRes, residentsRes, fee] = await data;
  const { months } = monthlySummary(allExpensesRes.data, allPaymentsRes.data, residentsRes.data, fee);
  const payYear = payMonth.slice(0, 4);
  // Years with payments or expenses, newest first; this month's year is always there.
  const years = [...new Set([payYear, ...months.map((m) => m.month.slice(0, 4))])].sort((a, b) => b.localeCompare(a));
  // A year with no data (typed in the address bar) falls back to this year.
  const shown = year === "all" || years.includes(year) ? year : payYear;
  const allTime = add(months);
  const dash = <span className="text-slate-400">—</span>;
  const money = (n: number) => (fee ? formatUsd(n) : "—");
  const remainingClass = (n: number) => cn("font-semibold tabular-nums", n < 0 ? "text-red-600" : "text-slate-900");

  const columns = [
    { label: shown === "all" ? t("Year") : t("Month") },
    { label: t("Expected"), className: "text-right" },
    { label: t("Paid"), className: "text-right" },
    { label: t("Unpaid"), className: "text-right" },
    { label: t("Received"), className: "text-right" },
    { label: t("Unpaid amount"), className: "text-right" },
    { label: t("Expenses"), className: "text-right" },
    { label: t("Balance"), className: "text-right" },
  ];

  let rows: SummaryRow[];
  let total: Totals;
  if (shown === "all") {
    // One row per year; click a year to open its months. Student counts are per month, so no total for a year.
    const byYear = years.map((y) => ({ y, list: months.filter((m) => m.month.startsWith(`${y}-`)) })).filter((x) => x.list.length > 0);
    rows = byYear.map(({ y, list }) => {
      const s = add(list);
      return {
        key: y,
        className: y === payYear ? "bg-blue-50/60" : undefined,
        values: [y, s.due, 0, 0, s.collected, s.owed, s.spent, s.remaining],
        cellClassNames: [undefined, "tabular-nums", undefined, undefined, "tabular-nums", cn("tabular-nums", s.owed > 0 && "text-amber-600"), "tabular-nums", remainingClass(s.remaining)],
        cells: [
          <span key="y">
            <Link href={yearHref(y, payYear)} scroll={false} className="font-medium text-slate-900 hover:underline">{t.digits(y)} ›</Link>
            <span className="block text-xs font-normal text-slate-400">{t("{n} months", { n: list.length })}</span>
          </span>,
          money(s.due),
          dash,
          dash,
          formatUsd(s.collected),
          money(s.owed),
          formatUsd(s.spent),
          formatUsd(s.remaining),
        ],
      };
    });
    total = allTime;
  } else {
    const list = months.filter((m) => m.month.startsWith(`${shown}-`));
    rows = list.map((r) => ({
      key: r.month,
      className: r.month === payMonth ? "bg-blue-50/60" : undefined,
      values: [r.month, r.due, r.paidCount, r.notPaidCount, r.collected, r.owed, r.spent, r.remaining],
      cellClassNames: [
        undefined,
        "tabular-nums",
        "tabular-nums",
        cn("tabular-nums", r.notPaidCount > 0 && "text-amber-600"),
        "tabular-nums",
        cn("tabular-nums", r.owed > 0 && "text-amber-600"),
        "tabular-nums",
        remainingClass(r.remaining),
      ],
      cells: [
        <span key="m">
          <Link href={monthHref(r.month, payMonth)} className="font-medium text-slate-900 hover:underline">
            {t.date(formatMonth(`${r.month}-01`))}
          </Link>
          {r.month === payMonth && (
            <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-400">{t("This month")}</span>
          )}
        </span>,
        <span key="d">
          {money(r.due)}
          {fee ? <span className="block text-xs font-normal text-slate-400">{r.residents} × {formatUsd(fee)}</span> : null}
        </span>,
        r.paidCount,
        r.notPaidCount,
        formatUsd(r.collected),
        money(r.owed),
        formatUsd(r.spent),
        formatUsd(r.remaining),
      ],
    }));
    total = add(list);
  }

  const totalLabel = shown === "all" ? t("All years") : t("{year} total", { year: t.digits(shown) });
  const td = "truncate px-3 py-3 text-right tabular-nums text-slate-900";

  return (
    <>
      <YearBar years={years} shown={shown} payYear={payYear} t={t} />
      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title={t("No months yet")}
            description={t("Months show here once there are payments or expenses.")}
          />
        </Card>
      ) : (
        <Card>
          <SummaryTable
            columns={columns}
            rows={rows}
            // Phones: the total as a card (same numbers as the footer rows below).
            footerCells={[
              <span key="a">
                {totalLabel}
                {shown === "all" && (
                  <span className="block text-xs font-normal text-slate-500">
                    {t("All time balance")}: <span className={allTime.remaining < 0 ? "text-red-600" : undefined}>{formatUsd(allTime.remaining)}</span>
                  </span>
                )}
              </span>,
              money(total.due),
              "—",
              "—",
              formatUsd(total.collected),
              money(total.owed),
              formatUsd(total.spent),
              <span key="r" className={total.remaining < 0 ? "text-red-600" : "text-slate-900"}>{formatUsd(total.remaining)}</span>,
            ]}
            footer={
              <tfoot className="bg-slate-50 shadow-[0_-1px_0_0_var(--color-slate-200)]">
                <tr className="font-semibold">
                  <td className="truncate px-3 py-3 text-slate-900">{totalLabel}</td>
                  <td className={td}>{money(total.due)}</td>
                  {/* Student counts are per month: adding them up across months means nothing, so no total. */}
                  <td className="truncate px-3 py-3 text-right text-slate-400">—</td>
                  <td className="truncate px-3 py-3 text-right text-slate-400">—</td>
                  <td className={td}>{formatUsd(total.collected)}</td>
                  <td className={td}>{money(total.owed)}</td>
                  <td className={td}>{formatUsd(total.spent)}</td>
                  <td className={cn(td, total.remaining < 0 && "text-red-600")}>{formatUsd(total.remaining)}</td>
                </tr>
                {/* Every year together: the real cash balance. Only in All years; a single year shows just its own total. */}
                {shown === "all" && (
                  <tr className="text-sm text-slate-500">
                    <td colSpan={7} className="px-3 pb-3 pt-0">{t("All time balance")}</td>
                    <td className={cn("px-3 pb-3 pt-0 text-right font-medium tabular-nums", allTime.remaining < 0 && "text-red-600")}>
                      {formatUsd(allTime.remaining)}
                    </td>
                  </tr>
                )}
              </tfoot>
            }
          />
        </Card>
      )}
    </>
  );
}

/** Year tabs, newest first, then All years. Same look as the Setup tabs. */
function YearBar({ years, shown, payYear, t }: { years: string[]; shown: string; payYear: string; t: T }) {
  return (
    <nav aria-label={t("Year")} className="mb-4 flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_rgb(226_232_240)]">
      {[...years, "all"].map((y) => (
        <Link
          key={y}
          href={yearHref(y, payYear)}
          scroll={false}
          prefetch
          aria-current={y === shown ? "page" : undefined}
          className={cn(
            "whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium",
            y === shown ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800",
          )}
        >
          {y === "all" ? t("All years") : t.digits(y)}
        </Link>
      ))}
    </nav>
  );
}
