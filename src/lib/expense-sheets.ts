import "server-only";
import { formatMonth } from "@/lib/format";
import { EXPENSE_CATEGORIES } from "@/lib/validation";
import { ExcelJS, addTable, addTotalRow } from "@/lib/xlsx";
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
