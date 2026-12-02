import "server-only";
import { formatMonth } from "@/lib/format";
import { EXPENSE_CATEGORIES } from "@/lib/validation";
import { ExcelJS, addTable, addTotalRow } from "@/lib/xlsx";
import { monthlySummary, type SummaryPayment, type SummaryResident } from "@/lib/monthly-summary";
import type { DormExpense } from "@/lib/types";

export const CATEGORY_LABEL = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.value, c.label])) as Record<string, string>;

/** A totals sheet (month × category), then (unless perMonth is false) one sheet per month. Expenses must be sorted oldest first. */
export function addExpenseSheets(wb: ExcelJS.Workbook, expenses: DormExpense[], { totalSheetName = "Total", perMonth = true } = {}) {
  const byMonth = new Map<string, DormExpense[]>();
  for (const r of expenses) {
    const key = r.for_month.slice(0, 7);
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key)!.push(r);
  }

  const totalRows = [...byMonth].map(([month, rows]) => {
    const perCat = EXPENSE_CATEGORIES.map((c) => rows.filter((r) => r.category === c.value).reduce((s, r) => s + Number(r.amount), 0));
    return [formatMonth(`${month}-01`), ...perCat, perCat.reduce((a, b) => a + b, 0)];
  });
  const total = addTable(
    wb,
    totalSheetName,
    [{ header: "Month", width: 18 }, ...EXPENSE_CATEGORIES.map((c) => ({ header: c.label, width: 20, money: true })), { header: "Total", width: 16, money: true }],
    totalRows,
  );
  if (totalRows.length) addTotalRow(total, 1, EXPENSE_CATEGORIES.map((_, i) => i + 2).concat(EXPENSE_CATEGORIES.length + 2));
  else total.addRow(["No expenses yet"]);

  if (!perMonth) return;
  for (const [month, rows] of byMonth) {
    const ws = addTable(
      wb,
      formatMonth(`${month}-01`),
      [{ header: "Date", width: 12 }, { header: "Category", width: 22 }, { header: "Expense", width: 36 }, { header: "Amount", width: 14, money: true }, { header: "Note", width: 40 }],
      rows.map((r) => [r.spent_on, CATEGORY_LABEL[r.category] ?? r.category, r.title, Number(r.amount), r.note ?? ""]),
    );
    addTotalRow(ws, 3, [4]);
  }
}

/**
 * "Monthly summary" sheet: total due, students paid / not paid, collected, spent and remaining
 * for each month, oldest first, with a total row for all months. Same numbers as the Expenses page.
 */
export function addMonthlySummarySheet(
  wb: ExcelJS.Workbook,
  expenses: Pick<DormExpense, "for_month" | "amount">[],
  payments: SummaryPayment[],
  residents: SummaryResident[],
  fee: number | null,
  name = "Monthly summary",
) {
  const { months } = monthlySummary(expenses, payments, residents, fee);
  const rows = [...months]
    .reverse()
    .map((r) => [formatMonth(`${r.month}-01`), r.residents, fee ? r.due : null, r.paidCount, r.notPaidCount, r.collected, r.spent, r.remaining]);

  const ws = addTable(
    wb,
    name,
    [
      { header: "Month", width: 18 },
      { header: "Residents", width: 12 },
      { header: "Total due", width: 16, money: true },
      { header: "Students paid", width: 15 },
      { header: "Students not paid", width: 18 },
      { header: "Collected", width: 16, money: true },
      { header: "Spent", width: 16, money: true },
      { header: "Remaining", width: 16, money: true },
    ],
    rows,
  );
  if (rows.length) addTotalRow(ws, 1, [2, 3, 4, 5, 6, 7, 8]).getCell(1).value = "All months";
  else ws.addRow(["No payments or expenses yet"]);
  return ws;
}
