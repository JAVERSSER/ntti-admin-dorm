import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { RESIDENT_COLUMNS, RESIDENT_COLUMN_HELP, residentExamples } from "@/lib/resident-csv";
import { ExcelJS, addTable, styleHeader, xlsxResponse } from "@/lib/xlsx";
import { degreeNames } from "@/lib/degrees";
import { majorNames } from "@/lib/majors";
import { gradeNames } from "@/lib/grades";
import type { DormResident } from "@/lib/types";

export const runtime = "nodejs";

/** Column widths of the "Students" sheet, in the order of RESIDENT_COLUMNS. */
const WIDTHS = [10, 26, 16, 20, 26, 10, 14, 36];

/**
 * The sample file for Upload, as Excel in Khmer font: the "Students" sheet has the exact header row and
 * two example rows: the first two current residents, copied exactly (so uploading the sample unchanged
 * changes nothing), or made-up students from this dormitory's own lists when there are fewer than two.
 * A "How to fill" sheet explains each column. Upload reads only the "Students" sheet.
 */
export async function GET() {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const [residentsRes, roomsRes, degrees, majors, grades] = await Promise.all([
    supabase.from("dorm_residents").select("*").eq("is_active", true).order("room").order("full_name").limit(2),
    supabase.from("rooms").select("name").eq("is_active", true).order("name").limit(2),
    degreeNames(supabase, true),
    majorNames(supabase, true),
    gradeNames(supabase, true),
  ]);
  const rooms = (roomsRes.data ?? []).map((r) => r.name as string);
  const pick = (list: string[], i: number, fallback: string) => list[i] ?? list[0] ?? fallback;

  const t = await getT();

  // Real residents first; made-up rows only fill in when the dormitory has fewer than two.
  const real = residentExamples((residentsRes.data ?? []) as DormResident[]);
  const madeUp = [
    [pick(rooms, 0, "A101"), "សុខ ដារា", "012 345 678", pick(degrees, 0, "Bachelor's degree"), pick(majors, 0, "Information Technology"), pick(grades, 0, "Year 1"), "NTTI", ""],
    [pick(rooms, 1, "A102"), "Chan Sophea", "", pick(degrees, 1, "Bachelor's degree"), pick(majors, 1, "Accounting"), pick(grades, 1, "Year 2"), "NTTI", t("Example row: replace with your residents")],
  ];
  const examples = [...real, ...madeUp.slice(real.length)].slice(0, 2);

  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  // The "Students" sheet keeps its English name and column names: Upload looks for them exactly.
  const students = addTable(
    wb,
    "Students",
    RESIDENT_COLUMNS.map((c, i) => ({ header: c, width: WIDTHS[i] })),
    examples,
  );
  // Keep what people type as text (e.g. room "001" stays "001", not 1).
  students.columns.forEach((col) => (col.numFmt = "@"));
  students.autoFilter = undefined;

  const help = wb.addWorksheet(t("How to fill"));
  help.columns = [{ header: t("Column"), width: 16 }, { header: t("Required"), width: 11 }, { header: t("What to write"), width: 48 }];
  styleHeader(help.getRow(1));
  for (const c of RESIDENT_COLUMNS) {
    help.addRow([c, t(RESIDENT_COLUMN_HELP[c].required ? "Yes" : "No"), t(RESIDENT_COLUMN_HELP[c].help)]);
  }
  help.addRow([]);
  for (const rule of [
    "Fill the Students sheet: one resident per row, under the first row.",
    "Do not add, remove, rename or move any column. The upload is rejected if the columns change.",
    real.length
      ? "The example rows are residents already in the system. Keep them as they are, or replace them with other residents."
      : "Replace the two example rows with your real residents.",
    "Upload this .xlsx file directly, or save it as CSV UTF-8 and upload that.",
  ]) {
    help.addRow([`• ${t(rule)}`]);
  }

  return xlsxResponse(wb, "residents-sample.xlsx");
}
