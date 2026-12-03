/**
 * The resident CSV layout for Upload. A file must follow the sample file (/residents/sample) exactly:
 * the same columns, with the same names, in the same order, and no extra columns.
 * Used in the browser (instant check before uploading) and on the server (the real check).
 */
export const RESIDENT_COLUMNS = ["room", "full_name", "phone", "degree", "major", "grade", "institution", "note"] as const;
export type ResidentColumn = (typeof RESIDENT_COLUMNS)[number];

/**
 * Example rows for the Upload dialog and the downloaded sample: the first two current residents
 * (from a list already sorted by room, then name), as cells in the order of RESIDENT_COLUMNS.
 */
export function residentExamples(rows: readonly ({ is_active: boolean } & Partial<Record<ResidentColumn, string | null>>)[]): string[][] {
  return rows
    .filter((r) => r.is_active)
    .slice(0, 2)
    .map((r) => RESIDENT_COLUMNS.map((c) => r[c] ?? ""));
}

/** What each column means, shown in the Upload dialog. */
export const RESIDENT_COLUMN_HELP: Record<ResidentColumn, { required: boolean; help: string }> = {
  room: { required: true, help: "Room name, e.g. A101" },
  full_name: { required: true, help: "Resident's full name" },
  phone: { required: false, help: "Phone number, e.g. 012 345 678" },
  degree: { required: false, help: "e.g. Bachelor's degree" },
  major: { required: false, help: "e.g. Information Technology" },
  grade: { required: false, help: "e.g. Year 1" },
  institution: { required: false, help: "School code, as on the Schools page" },
  note: { required: false, help: "Anything else (optional)" },
};

/** Most data rows one upload may have. */
export const MAX_RESIDENT_ROWS = 2000;

type Translate = (text: string, vars?: Record<string, string | number>) => string;

const norm = (h: string) => h.replace(/^﻿/, "").trim().toLowerCase();

/** Cells without the empty ones Excel sometimes leaves at the end of a row. */
function trimEnd(cells: string[]): string[] {
  const out = [...cells];
  while (out.length && out[out.length - 1].trim() === "") out.pop();
  return out;
}

/**
 * Check a parsed CSV (header row + data rows) against the sample layout.
 * Returns an error message to show (the file is rejected), or null if the layout is correct.
 * Only the layout is checked here; each row's values are checked on the server.
 */
export function checkResidentTable(table: string[][], t: Translate): string | null {
  if (table.length === 0) return t("Rejected: the file is empty.");
  const header = trimEnd(table[0]).map(norm);
  const expected = RESIDENT_COLUMNS.join(", ");

  // A different file altogether (another export, a report, or a list whose header row was deleted):
  // say so plainly instead of listing every missing column.
  const other = otherFileError(table, t);
  if (other) return other;

  const extra = header.filter((h) => !(RESIDENT_COLUMNS as readonly string[]).includes(h));
  const missing = RESIDENT_COLUMNS.filter((c) => !header.includes(c));
  if (extra.length || missing.length || header.length !== RESIDENT_COLUMNS.length) {
    return [
      t("Rejected: the columns don't match the sample file."),
      extra.length ? t("Extra column(s) not allowed: {columns}.", { columns: extra.map((c) => c || t("(empty)")).join(", ") }) : "",
      missing.length ? t("Missing column(s): {columns}.", { columns: missing.join(", ") }) : "",
      t("The first row must be exactly: {columns}", { columns: expected }),
    ]
      .filter(Boolean)
      .join(" ");
  }
  if (header.some((h, i) => h !== RESIDENT_COLUMNS[i])) {
    return t("Rejected: the columns are in the wrong order. The first row must be exactly: {columns}", { columns: expected });
  }

  return checkRows(table, t);
}

/**
 * Whether the file is clearly not the residents sample at all: its first row has no "full_name"
 * and fewer than half of the sample's column names. Returns the message to show, or null.
 */
export function otherFileError(table: string[][], t: Translate): string | null {
  if (table.length === 0) return null;
  const header = trimEnd(table[0]).map(norm);
  const known = header.filter((h) => (RESIDENT_COLUMNS as readonly string[]).includes(h)).length;
  if (header.includes("full_name") || known * 2 >= RESIDENT_COLUMNS.length) return null;

  const how = t("Download the sample file, put your residents in its “Students” sheet, and upload that file.");
  // The "Export pay status" list (Residents page) looks similar but is only for reading.
  if (header.includes(norm(t("Amount due"))) || header.includes("amount due")) {
    return `${t("Rejected: this is the “{name}” file. It is only for reading and can't be uploaded.", { name: t("Export pay status") })} ${how}`;
  }
  const shown = trimEnd(table[0]).map((c) => c.trim()).join(", ");
  const found = shown.length > 80 ? `${shown.slice(0, 80)}…` : shown;
  return `${t("Rejected: this is not the residents upload file. Its first row is “{found}”, but it must be: {columns}.", { found, columns: RESIDENT_COLUMNS.join(", ") })} ${how}`;
}

/** Row count and width, once the header is known to be right. */
function checkRows(table: string[][], t: Translate): string | null {
  const columns = RESIDENT_COLUMNS;
  const rows = table.slice(1);
  if (rows.length === 0) return t("Rejected: the file has no residents. Add one resident per row under the first row.");
  if (rows.length > MAX_RESIDENT_ROWS) return t("Rejected: too many rows (max {n}).", { n: MAX_RESIDENT_ROWS.toLocaleString("en-US") });

  const tooWide = rows.map((r, i) => (trimEnd(r).length > columns.length ? i + 2 : 0)).filter(Boolean);
  if (tooWide.length) {
    return t("Rejected: row(s) {rows} have more cells than the {n} columns in the sample. Remove the extra cells, or put text with commas in quotes.", {
      rows: `${tooWide.slice(0, 5).join(", ")}${tooWide.length > 5 ? "…" : ""}`,
      n: columns.length,
    });
  }
  return null;
}

/** Undo the formula guard toCsv adds (a leading ' before = + - @). */
export function unguardCell(v: string): string {
  return /^'[=+\-@]/.test(v) ? v.slice(1) : v;
}
