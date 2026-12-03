import { CheckCircle2, Circle, CircleStop } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { formatDate } from "@/lib/format";
import { formatUsd } from "@/lib/money";
import type { DormExpense, RecurringExpense } from "@/lib/types";
import type { T } from "@/i18n/core";
import { ExpenseFormButton } from "./expense-form";
import { BillFormButton } from "./bill-form";
import { recordAllBills, stopBill } from "./actions";
import { MonthlyBillsButton } from "./monthly-bills-button";

/**
 * "Monthly bills" button beside Add expense, with the number not yet recorded. It opens the monthly bills
 * (security guard, cleaning, …) for one month: ✓ once recorded as an expense of that month, ○ until then,
 * with Record (form filled in from the bill) and Record all unpaid.
 * Nothing is recorded on its own: an expense is money really paid.
 */
export function MonthlyBills({
  bills,
  recorded,
  month,
  periodLabel,
  categories,
  categoryName,
  today,
  t,
}: {
  /** Bills due in `month` (started in or before it). */
  bills: RecurringExpense[];
  /** The expenses of `month` recorded from a bill, by bill id. */
  recorded: Map<string, Pick<DormExpense, "amount" | "spent_on">>;
  /** YYYY-MM */
  month: string;
  periodLabel: string;
  categories: string[];
  categoryName: (c: string) => string;
  today: string;
  t: T;
}) {
  const unpaid = bills.filter((b) => !recorded.has(b.id));
  const unpaidTotal = unpaid.reduce((sum, b) => sum + Number(b.amount), 0);

  return (
    <MonthlyBillsButton
        unpaid={unpaid.length}
        title={t("Monthly bills · {period}", { period: periodLabel })}
        description={
          unpaid.length === 0
            ? t("All {n} recorded.", { n: bills.length })
            : t("{done} of {total} recorded · {amount} still to record", { done: bills.length - unpaid.length, total: bills.length, amount: formatUsd(unpaidTotal) })
        }
        actions={
          unpaid.length > 1 && (
            <ConfirmAction
              action={recordAllBills.bind(null, month)}
              title={t("Record all unpaid bills?")}
              description={t("{n} bills, {amount} in all, are added as expenses for {period}, spent today. Use Record on one bill instead to change its amount first.", {
                n: unpaid.length,
                amount: formatUsd(unpaidTotal),
                period: periodLabel,
              })}
              confirmLabel={t("Record all")}
              variant="primary"
              size="md"
            >
              {t("Record all unpaid")}
            </ConfirmAction>
          )
        }
      >
      {/* Edge to edge: the pop-up's side padding is 1rem on phones, 1.25rem from sm up. */}
      <ul className="-mx-4 -my-4 divide-y divide-slate-100 sm:-mx-5">
        {bills.map((b) => {
          const done = recorded.get(b.id);
          return (
            <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
              {done ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label={t("Recorded")} />
              ) : (
                <Circle className="h-5 w-5 shrink-0 text-slate-300" aria-label={t("Not recorded yet")} />
              )}
              <div className="min-w-0 flex-1">
                {/* Phones: the whole name, on two lines if needed; wider screens cut it with "…". */}
                <p className="text-sm text-slate-900 [overflow-wrap:anywhere] sm:truncate">
                  {b.title}
                  {b.payee_name && <span className="text-slate-500"> – {b.payee_name}</span>}
                </p>
                <p className="mt-0.5">
                  <Badge tone={b.category === "security" ? "blue" : b.category === "cleaning" ? "green" : "gray"}>{categoryName(b.category)}</Badge>
                </p>
              </div>
              <span className="shrink-0 text-right text-sm sm:w-24 font-semibold tabular-nums text-slate-900">
                {formatUsd(Number(done ? done.amount : b.amount))}
              </span>
              <div className="flex w-full items-center justify-end gap-1 sm:w-auto">
                {done ? (
                  <span className="mr-auto text-xs text-emerald-700 sm:mr-0 sm:whitespace-nowrap dark:text-emerald-400">
                    {t("Recorded {date}", { date: t.date(formatDate(done.spent_on)) })}
                  </span>
                ) : (
                  <ExpenseFormButton bill={b} categories={categories} defaultMonth={month} today={today} />
                )}
                <BillFormButton bill={b} categories={categories} />
                <ConfirmAction
                  action={stopBill.bind(null, b.id)}
                  title={t("Stop this monthly bill?")}
                  description={t("{name} no longer shows in Monthly bills. Expenses already recorded are kept.", { name: b.title })}
                  confirmLabel={t("Stop")}
                  confirmVariant="danger"
                  variant="ghost-danger"
                  size="icon"
                  label={t("Stop")}
                >
                  <CircleStop className="h-3.5 w-3.5" />
                </ConfirmAction>
              </div>
            </li>
          );
        })}
      </ul>
    </MonthlyBillsButton>
  );
}
