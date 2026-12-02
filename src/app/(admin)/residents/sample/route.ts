import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RESIDENT_COLUMNS, RESIDENT_COLUMN_HELP } from "@/lib/resident-csv";
import { ExcelJS, addTable, styleHeader, xlsxResponse } from "@/lib/xlsx";
import { degreeNames } from "@/lib/degrees";
import { majorNames } from "@/lib/majors";
import { gradeNames } from "@/lib/grades";

export const runtime = "nodejs";

/** Column widths of the "Students" sheet, in the order of RESIDENT_COLUMNS. */
const WIDTHS = [10, 26, 16, 20, 26, 10, 14, 36];

/**
 * The sample file for Upload, as Excel in Khmer font: the "Students" sheet has the exact header row and
 * two example students (values from this dormitory's own lists; the school is always NTTI); a
 * "How to fill" sheet explains each column. Upload reads only the "Students" sheet.
 */
export async function GET() {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const [roomsRes, degrees, majors, grades] = await Promise.all([
    supabase.from("rooms").select("name").eq("is_active", true).order("name").limit(2),
    degreeNames(supabase, true),
    majorNames(supabase, true),
    gradeNames(supabase, true),
  ]);
  const rooms = (roomsRes.data ?? []).map((r) => r.name as string);
  const pick = (list: string[], i: number, fallback: string) => list[i] ?? list[0] ?? fallback;

  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  const students = addTable(
    wb,
    "Students",
    RESIDENT_COLUMNS.map((c, i) => ({ header: c, width: WIDTHS[i] })),
    [
      [pick(rooms, 0, "A101"), "សុខ ដារា", "012 345 678", pick(degrees, 0, "Bachelor's degree"), pick(majors, 0, "Information Technology"), pick(grades, 0, "Year 1"), "NTTI", ""],
      [pick(rooms, 1, "A102"), "Chan Sophea", "", pick(degrees, 1, "Bachelor's degree"), pick(majors, 1, "Accounting"), pick(grades, 1, "Year 2"), "NTTI", "Example row: replace with your students"],
    ],
  );
  // Keep what people type as text (e.g. room "001" stays "001", not 1).
  students.columns.forEach((col) => (col.numFmt = "@"));
  students.autoFilter = undefined;

  const help = wb.addWorksheet("How to fill");
  help.columns = [{ header: "Column", width: 16 }, { header: "Required", width: 11 }, { header: "What to write", width: 48 }];
  styleHeader(help.getRow(1));
  for (const c of RESIDENT_COLUMNS) {
    help.addRow([c, RESIDENT_COLUMN_HELP[c].required ? "Yes" : "No", RESIDENT_COLUMN_HELP[c].help]);
  }
  help.addRow([]);
  for (const rule of [
    "Fill the Students sheet: one student per row, under the first row.",
    "Do not add, remove, rename or move any column. The upload is rejected if the columns change.",
    "Replace the two example rows with your real students.",
    "Upload this .xlsx file directly, or save it as CSV UTF-8 and upload that.",
  ]) {
    help.addRow([`• ${rule}`]);
  }

  return xlsxResponse(wb, "residents-sample.xlsx");
}
