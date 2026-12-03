import "server-only";
import { formatDate, formatMonth } from "@/lib/format";
import { categoryLabel, categoryText, categoryValues } from "@/lib/expense-categories";
import type { T } from "@/i18n/core";
import { ExcelJS, addTable, addTotalRow } from "@/lib/xlsx";
import { monthlySummary, type SummaryPayment, type SummaryResident } from "@/lib/monthly-summary";
import type { DormExpense } from "@/lib/types";

export { categoryLabel, categoryText };

/**
 * A totals sheet (month × category), then (unless perMonth is false) one sheet per month. Expenses must be sorted oldest first.
 * All text is in the admin's language (`t`); totalSheetName is the English key.
 */
export function addExpenseSheets(wb: ExcelJS.Workbook, expenses: DormExpense[], t: T, { totalSheetName = "Total", perMonth = true } = {}) {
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
    return [t.date(formatMonth(`${month}-01`)), ...perCat, perCat.reduce((a, b) => a + b, 0)];
  });
  const total = addTable(
    wb,
    t(totalSheetName),
    [{ header: t("Month"), width: 18 }, ...cats.map((c) => ({ header: categoryText(t, c), width: 20, money: true })), { header: t("Total"), width: 16, money: true }],
    totalRows,
  );
  if (totalRows.length) addTotalRow(total, 1, cats.map((_, i) => i + 2).concat(cats.length + 2), t("Total"));
  else total.addRow([t("No expenses yet")]);

  if (!perMonth) return;
  for (const [month, rows] of byMonth) {
    // Same columns as the list on the Expenses page: No. | Name | Category | Remark | Amount.
    // Like on the page, the note and date go under the remark (lines in one cell).
    const ws = addTable(
      wb,
      t.date(formatMonth(`${month}-01`)),
      [{ header: t("No."), width: 6 }, { header: t("Name"), width: 26 }, { header: t("Category"), width: 22 }, { header: t("Remark"), width: 44 }, { header: t("Amount"), width: 14, money: true }],
      rows.map((r, i) => [
        i + 1,
        r.payee_name ?? "",
        categoryText(t, r.category),
        [r.title, r.note, t.date(formatDate(r.spent_on))].filter(Boolean).join("\n"),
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
    addTotalRow(ws, 4, [5], t("Total"));
  }
}

/**
 * "Monthly summary" sheet: expected, paid / unpaid students, received, unpaid amount, expenses and balance
 * for each month, oldest first, with a total row for all months. Same numbers as the Expenses page.
 */
export function addMonthlySummarySheet(
  wb: ExcelJS.Workbook,
  expenses: Pick<DormExpense, "for_month" | "amount">[],
  payments: SummaryPayment[],
  residents: SummaryResident[],
  fee: number | null,
  t: T,
  { name = t("Monthly summary"), year }: { name?: string; year?: string } = {},
) {
  const { months } = monthlySummary(expenses, payments, residents, fee);
  const rows = months
    .filter((r) => !year || r.month.startsWith(`${year}-`))
    .reverse()
    .map((r) => [t.date(formatMonth(`${r.month}-01`)), r.residents, fee ? r.due : null, r.paidCount, r.notPaidCount, r.collected, fee ? r.owed : null, r.spent, r.remaining]);

  const ws = addTable(
    wb,
    name,
    [
      { header: t("Month"), width: 18 },
      { header: t("Residents"), width: 12 },
      { header: t("Expected"), width: 16, money: true },
      { header: t("Paid residents"), width: 15 },
      { header: t("Unpaid residents"), width: 18 },
      { header: t("Received"), width: 16, money: true },
      { header: t("Unpaid amount"), width: 16, money: true },
      { header: t("Expenses"), width: 16, money: true },
      { header: t("Balance"), width: 16, money: true },
    ],
    rows,
  );
  // Not Paid / Unpaid students (4, 5): counts per month do not add up.
  if (rows.length) addTotalRow(ws, 1, [2, 3, 6, 7, 8, 9], year ? t("{year} total", { year: t.digits(year) }) : t("All months"));
  else ws.addRow([t("No payments or expenses yet")]);
  return ws;
}

/**
 * "By year" sheet: one row per year (oldest first) with expected, received, unpaid amount, expenses and balance,
 * like "All years" on the Monthly summary page. Student counts are per month, so they are left out.
 */
export function addYearlySummarySheet(
  wb: ExcelJS.Workbook,
  expenses: Pick<DormExpense, "for_month" | "amount">[],
  payments: SummaryPayment[],
  residents: SummaryResident[],
  fee: number | null,
  t: T,
  name = t("By year"),
) {
  const { months } = monthlySummary(expenses, payments, residents, fee);
  const byYear = new Map<string, { months: number; due: number; collected: number; owed: number; spent: number; remaining: number }>();
  for (const m of months) {
    const y = m.month.slice(0, 4);
    const a = byYear.get(y) ?? { months: 0, due: 0, collected: 0, owed: 0, spent: 0, remaining: 0 };
    byYear.set(y, { months: a.months + 1, due: a.due + m.due, collected: a.collected + m.collected, owed: a.owed + m.owed, spent: a.spent + m.spent, remaining: a.remaining + m.remaining });
  }
  const rows = [...byYear]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([y, s]) => [y, s.months, fee ? s.due : null, s.collected, fee ? s.owed : null, s.spent, s.remaining]);

  const ws = addTable(
    wb,
    name,
    [
      { header: t("Year"), width: 12 },
      { header: t("Months"), width: 10 },
      { header: t("Expected"), width: 16, money: true },
      { header: t("Received"), width: 16, money: true },
      { header: t("Unpaid amount"), width: 16, money: true },
      { header: t("Expenses"), width: 16, money: true },
      { header: t("Balance"), width: 16, money: true },
    ],
    rows,
  );
  if (rows.length) addTotalRow(ws, 1, [2, 3, 4, 5, 6, 7], t("All years"));
  else ws.addRow([t("No payments or expenses yet")]);
  return ws;
}
