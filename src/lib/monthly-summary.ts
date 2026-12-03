import { matchPayments, nameKey, type PayState, type SubmissionLite } from "@/lib/match";
import { paidAmount } from "@/lib/money";
import type { DormExpense, DormResident } from "@/lib/types";

/** Who counts as not paid: the same as the Residents page and "Export unpaid" (no payment, or rejected). */
const NOT_PAID: PayState[] = ["unpaid", "rejected"];

export type SummaryPayment = SubmissionLite & { for_month: string };
export type SummaryResident = Pick<DormResident, "id" | "room" | "full_name" | "is_active" | "created_at">;

export interface MonthSummary {
  /** YYYY-MM */
  month: string;
  /** Residents living there that month (today's active residents added by then). */
  residents: number;
  /** residents × monthly fee (0 when the fee is not set), shown as "Expected" on the Monthly summary page. */
  due: number;
  /** Students with an approved payment that month, each counted once (by name). */
  paidCount: number;
  /** Active residents with no payment, or only a rejected one, that month. */
  notPaidCount: number;
  collected: number;
  /** Total due minus collected, never below 0 (0 when the fee is not set). */
  owed: number;
  spent: number;
  remaining: number;
}

const ymInPhnomPenh = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Phnom_Penh" }).format(new Date(iso)).slice(0, 7);

/**
 * Residents, expected, paid students, unpaid students, received, unpaid amount, expenses and balance for each month that has
 * payments or expenses, newest first, plus the all-months total.
 *
 * Not paid uses today's active residents (the app keeps no move-out history), and leaves a
 * resident out of the months before they were added.
 */
export function monthlySummary(
  expenses: Pick<DormExpense, "for_month" | "amount">[],
  payments: SummaryPayment[],
  residents: SummaryResident[],
  fee: number | null,
): { months: MonthSummary[]; total: Omit<MonthSummary, "month"> } {
  const spentBy = new Map<string, number>();
  for (const e of expenses) spentBy.set(e.for_month.slice(0, 7), (spentBy.get(e.for_month.slice(0, 7)) ?? 0) + Number(e.amount));
  const paymentsBy = new Map<string, SummaryPayment[]>();
  for (const p of payments) {
    const k = p.for_month.slice(0, 7);
    (paymentsBy.get(k) ?? paymentsBy.set(k, []).get(k)!).push(p);
  }

  const active = residents.filter((r) => r.is_active).map((r) => ({ ...r, since: ymInPhnomPenh(r.created_at) }));
  const keys = [...new Set([...spentBy.keys(), ...paymentsBy.keys()])].sort((a, b) => b.localeCompare(a));

  const months = keys.map((month) => {
    const subs = paymentsBy.get(month) ?? [];
    const approved = subs.filter((s) => s.status === "approved");
    const living = active.filter((r) => r.since <= month);
    const { result } = matchPayments(living, subs);
    const collected = approved.reduce((s, p) => s + paidAmount(p, fee), 0);
    const spent = spentBy.get(month) ?? 0;
    return {
      month,
      residents: living.length,
      due: living.length * (fee ?? 0),
      paidCount: new Set(approved.map((s) => nameKey(s.student_name))).size,
      notPaidCount: living.filter((r) => NOT_PAID.includes(result.get(r.id)?.state ?? "unpaid")).length,
      collected,
      owed: fee ? Math.max(0, living.length * fee - collected) : 0,
      spent,
      remaining: collected - spent,
    };
  });

  const total = months.reduce(
    (a, r) => ({
      residents: a.residents + r.residents,
      due: a.due + r.due,
      paidCount: a.paidCount + r.paidCount,
      notPaidCount: a.notPaidCount + r.notPaidCount,
      collected: a.collected + r.collected,
      owed: a.owed + r.owed,
      spent: a.spent + r.spent,
      remaining: a.remaining + r.remaining,
    }),
    { residents: 0, due: 0, paidCount: 0, notPaidCount: 0, collected: 0, owed: 0, spent: 0, remaining: 0 },
  );
  return { months, total };
}
