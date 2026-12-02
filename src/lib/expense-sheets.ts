import "server-only";
import { formatDate, formatMonth } from "@/lib/format";
import { categoryLabel, categoryValues } from "@/lib/expense-categories";
import { ExcelJS, addTable, addTotalRow } from "@/lib/xlsx";
import { monthlySummary, type SummaryPayment, type SummaryResident } from "@/lib/monthly-summary";
import type { DormExpense } from "@/lib/types";

export { categoryLabel };

/** A totals sheet (month × category), then (unless perMonth is false) one sheet per month. Expenses must be sorted oldest first. */
export function addExpenseSheets(wb: ExcelJS.Workbook, expenses: DormExpense[], { totalSheetName = "Total", perMonth = true } = {}) {
  const byMonth = new Map<string, DormExpense[]>();
  for (const r of expenses) {
    const key = r.for_month.slice(0, 7);
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key)!.push(r);
  }

  // One column per category: the built-in ones, plus every category typed by hand.
  const cats = categoryValues(expenses.map((r) => r.category));
  const totalRows = [...byMonth].map(([month, rows]) => {
    const perCat = cats.map((c) => rows.filter((r) => r.category === c).reduce((s, r) => s + Number(r.amount), 0));
    return [formatMonth(`${month}-01`), ...perCat, perCat.reduce((a, b) => a + b, 0)];
  });
  const total = addTable(
    wb,
    totalSheetName,
    [{ header: "Month", width: 18 }, ...cats.map((c) => ({ header: categoryLabel(c), width: 20, money: true })), { header: "Total", width: 16, money: true }],
    totalRows,
  );
  if (totalRows.length) addTotalRow(total, 1, cats.map((_, i) => i + 2).concat(cats.length + 2));
  else total.addRow(["No expenses yet"]);

  if (!perMonth) return;
  for (const [month, rows] of byMonth) {
    // Same columns as the list on the Expenses page: No. | Name | Category | Remark | Amount.
    // Like on the page, the note and date go under the remark (lines in one cell).
    const ws = addTable(
      wb,
      formatMonth(`${month}-01`),
      [{ header: "No.", width: 6 }, { header: "Name", width: 26 }, { header: "Category", width: 22 }, { header: "Remark", width: 44 }, { header: "Amount", width: 14, money: true }],
      rows.map((r, i) => [
        i + 1,
        r.payee_name ?? "",
        categoryLabel(r.category),
        [r.title, r.note, formatDate(r.spent_on)].filter(Boolean).join("\n"),
        Number(r.amount),
      ]),
    );
    // Wrap the lines, and make each row tall enough for its longest cell (otherwise rows get one line's height).
    ws.eachRow((row, n) => {
      if (n === 1) return;
      let lines = 1;
      row.eachCell((cell) => {
        cell.alignment = { ...cell.alignment, wrapText: true, vertical: "top" };
        if (typeof cell.value === "string") lines = Math.max(lines, cell.value.split("\n").length);
      });
      row.height = 18 * lines + 4;
    });
    ws.getColumn(1).alignment = { horizontal: "center", vertical: "top" };
    addTotalRow(ws, 4, [5]);
  }
}

/**
 * "Monthly summary" sheet: total due, students paid / not paid, collected, still owed, spent and remaining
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
    .map((r) => [formatMonth(`${r.month}-01`), r.residents, fee ? r.due : null, r.paidCount, r.notPaidCount, r.collected, fee ? r.owed : null, r.spent, r.remaining]);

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
      { header: "Still owed", width: 16, money: true },
      { header: "Spent", width: 16, money: true },
      { header: "Remaining", width: 16, money: true },
    ],
    rows,
  );
  if (rows.length) addTotalRow(ws, 1, [2, 3, 6, 7, 8, 9]) // not Students paid / not paid (4, 5): counts per month do not add up.getCell(1).value = "All months";
  else ws.addRow(["No payments or expenses yet"]);
  return ws;
}
