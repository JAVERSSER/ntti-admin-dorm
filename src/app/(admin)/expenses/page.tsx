import Link from "next/link";
import { ArrowDownCircle, Scale, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { currentMonth, formatDate, formatMonth, monthOptions, sanitizeSearch } from "@/lib/format";
import { formatUsd, monthlyFee, paidAmount } from "@/lib/money";
import { EXPENSE_CATEGORIES } from "@/lib/validation";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { SortableTable } from "@/components/ui/sortable-table";
import { Badge } from "@/components/ui/badge";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState, ErrorNotice } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { MonthSelect } from "../payments/month-select";
import { ExpenseFormButton } from "./expense-form";
import { deleteExpense } from "./actions";
import type { DormExpense, PaymentSubmission } from "@/lib/types";
import { getT } from "@/i18n/server";

const CATEGORY_LABEL = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.value, c.label])) as Record<string, string>;

/** Bar colours for the category breakdown, biggest category first. */
const CATEGORY_BAR = ["bg-blue-500", "bg-emerald-500", "bg-amber-400", "bg-violet-500", "bg-rose-400", "bg-slate-400"];

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const sp = await searchParams;
  const months = monthOptions(24);
  const monthParam = one(sp.month) || currentMonth();
  const month = monthParam === "all" || months.some((m) => m.value === monthParam) ? monthParam : currentMonth();
  const category = one(sp.category);
  const q = sanitizeSearch(one(sp.q));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Phnom_Penh" }).format(new Date());

  const supabase = await createClient();
  const t = await getT();
  let list = supabase.from("dorm_expenses").select("*");
  if (month !== "all") list = list.eq("for_month", `${month}-01`);
  if (EXPENSE_CATEGORIES.some((c) => c.value === category)) list = list.eq("category", category);
  if (q) list = list.or(`title.ilike.%${q}%,note.ilike.%${q}%`);

  // Money collected in the same month, to show what is left after spending.
  let paymentsQ = supabase.from("payment_submissions").select("status, amount").eq("status", "approved");
  if (month !== "all") paymentsQ = paymentsQ.eq("for_month", `${month}-01`);

  const [listRes, paymentsRes, fee] = await Promise.all([
    list.order("spent_on", { ascending: false }).order("created_at", { ascending: false }).limit(2000),
    paymentsQ.limit(5000),
    monthlyFee(supabase),
  ]);
  const rows = (listRes.data ?? []) as DormExpense[];
  const spent = rows.reduce((sum, r) => sum + Number(r.amount), 0);
  const collected = ((paymentsRes.data ?? []) as Pick<PaymentSubmission, "status" | "amount">[]).reduce((s, r) => s + paidAmount(r, fee), 0);
  const balance = collected - spent;
  const periodLabel = month === "all" ? t("All months") : t.date(formatMonth(`${month}-01`));
  const filtered = Boolean(q || category);

  // Spent per category, biggest first; each one links to the same view filtered by it.
  const byCategory = EXPENSE_CATEGORIES.map((c) => ({
    ...c,
    total: rows.filter((r) => r.category === c.value).reduce((sum, r) => sum + Number(r.amount), 0),
  }))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);
  const categoryHref = (value: string) => {
    const p = new URLSearchParams();
    if (month !== currentMonth()) p.set("month", month);
    if (q) p.set("q", one(sp.q));
    p.set("category", value);
    return `/expenses?${p}`;
  };

  return (
    <>
      <PageHeader
        title={t("Expenses")}
        description={t("Money spent on the dormitory · {period}", { period: periodLabel })}
        actions={
          <div className="flex flex-wrap gap-2">
            <ExpenseFormButton months={months} defaultMonth={month === "all" ? currentMonth() : month} today={today} />
          </div>
        }
      />
      {listRes.error && <ErrorNotice message={listRes.error.message} />}

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label={t("Collected")} value={formatUsd(collected)} icon={<Wallet className="h-5 w-5" />} accent="green" hint={t("Approved payments · {period}", { period: periodLabel })} />
        <StatCard label={t("Spent")} value={formatUsd(spent)} icon={<ArrowDownCircle className="h-5 w-5" />} accent="red" hint={filtered ? t("Matching the filters") : t(rows.length === 1 ? "{n} expense" : "{n} expenses", { n: rows.length })} />
        <StatCard label={t("Balance")} value={formatUsd(balance)} icon={<Scale className="h-5 w-5" />} accent={balance < 0 ? "amber" : "blue"} hint={t(balance < 0 ? "Spent more than collected" : "Collected − spent")} />
      </div>

      {!category && spent > 0 && (
        <Card className="mb-6 p-4">
          <p className="text-sm font-semibold text-slate-900">{t("Spent by category")}</p>
          <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            {byCategory.map((c, i) => (
              <div key={c.value} className={CATEGORY_BAR[i % CATEGORY_BAR.length]} style={{ width: `${(c.total / spent) * 100}%` }} />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-2">
            {byCategory.map((c, i) => (
              <li key={c.value}>
                <Link href={categoryHref(c.value)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50">
                  <span className={`h-2.5 w-2.5 rounded-full ${CATEGORY_BAR[i % CATEGORY_BAR.length]}`} />
                  <span className="font-medium text-slate-900">{t(c.label)}</span>
                  <span className="tabular-nums text-slate-600">{formatUsd(c.total)}</span>
                  <span className="tabular-nums text-slate-400">{Math.round((c.total / spent) * 100)}%</span>
                </Link>
              </li>
            ))}
          </ul>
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
