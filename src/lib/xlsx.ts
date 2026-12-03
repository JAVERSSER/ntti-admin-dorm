import "server-only";
import ExcelJS from "exceljs";

/** Shared helpers for the Excel (.xlsx) exports. */

export const USD = '"$"#,##0.00';

/**
 * Khmer fonts for the exports. Khmer OS fonts are the standard in Cambodian schools and offices;
 * if one is missing on a computer, Excel substitutes another font that still shows Khmer.
 */
export const KHMER_FONT = "Khmer OS Battambang";
export const KHMER_TITLE_FONT = "Khmer OS Muol Light";
const FONT_SIZE = 11;
const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };

/** Neutralise spreadsheet formulas in user-typed text. */
export function safe(v: string | null | undefined): string {
  const s = v ?? "";
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
}

export function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true };
  row.eachCell((c) => (c.fill = HEADER_FILL));
}

export interface Column {
  header: string;
  width?: number;
  money?: boolean;
}

/** A sheet with a bold, frozen header row and an auto-filter, filled with `rows`. */
export function addTable(wb: ExcelJS.Workbook, name: string, columns: Column[], rows: ExcelJS.CellValue[][]): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.header, width: c.width ?? 16, style: c.money ? { numFmt: USD } : {} }));
  styleHeader(ws.getRow(1));
  for (const r of rows) ws.addRow(r.map((v) => (typeof v === "string" ? safe(v) : v)));
  if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return ws;
}

/** Bold total row (`label`, already translated) summing the given 1-based columns over the data rows. */
export function addTotalRow(ws: ExcelJS.Worksheet, labelColumn: number, sumColumns: number[], label = "Total") {
  const last = ws.rowCount;
  const cells: ExcelJS.CellValue[] = [];
  cells[labelColumn - 1] = label;
  for (const c of sumColumns) {
    const col = ws.getColumn(c).letter;
    cells[c - 1] = { formula: `SUM(${col}2:${col}${last})` } as ExcelJS.CellFormulaValue;
  }
  const row = ws.addRow(cells);
  row.font = { bold: true };
  row.eachCell((c) => (c.border = { top: { style: "thin" } }));
  return row;
}

/**
 * Give every cell the Khmer font, keeping its bold / italic / size / colour.
 * Cells already using KHMER_TITLE_FONT keep it.
 */
export function applyKhmerFont(wb: ExcelJS.Workbook) {
  wb.eachSheet((ws) => {
    ws.eachRow({ includeEmpty: true }, (row) => {
      row.eachCell({ includeEmpty: true }, (cell) => {
        const f = cell.font ?? {};
        cell.font = { size: FONT_SIZE, ...f, name: f.name === KHMER_TITLE_FONT ? KHMER_TITLE_FONT : KHMER_FONT };
      });
      // Khmer letters have marks above and below; give rows a little more height so they are not cut off.
      if (!row.height) row.height = 20;
    });
  });
}

/** Apply the Khmer font, then send the workbook as a download. */
export async function xlsxResponse(wb: ExcelJS.Workbook, filename: string): Promise<Response> {
  applyKhmerFont(wb);
  const buffer = await wb.xlsx.writeBuffer();
  return new Response(buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

/**
 * One sheet of an uploaded .xlsx as rows of text (what each cell shows in Excel),
 * without empty rows, like parseCsv returns for a CSV. Reads the sheet named `preferred`
 * (any letter case) wherever it is in the file, otherwise the first sheet.
 */
export async function readFirstSheet(data: ArrayBuffer, preferred?: string): Promise<string[][] & { found?: boolean }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  const named = preferred ? wb.worksheets.find((w) => w.name.trim().toLowerCase() === preferred.toLowerCase()) : undefined;
  const ws = named ?? wb.worksheets[0];
  if (!ws) return [];
  const rows: string[][] = [];
  ws.eachRow((row) => {
    const cells: string[] = [];
    for (let i = 1; i <= row.cellCount; i++) cells.push(row.getCell(i).text ?? "");
    if (cells.some((c) => c.trim() !== "")) rows.push(cells);
  });
  /** Whether the `preferred` sheet was found (false = the first sheet was read instead). */
  return Object.assign(rows, { found: !!named });
}

export { ExcelJS };
