import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { loadUnpaid } from "@/lib/unpaid-residents";
import { ExcelJS, addTable, addTotalRow, xlsxResponse } from "@/lib/xlsx";

export const runtime = "nodejs";

/** Same wording as the not-paid PDF. */
const UNPAID = "មិនទាន់បង់";
const REJECTED = "បង់ខុស / ត្រូវបដិសេធ";

/**
 * Residents who have not paid for a month, as Excel: the same people as the not-paid PDF
 * (same month and filters), one row per student with what they owe.
 */
export async function GET(req: NextRequest) {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const list = await loadUnpaid(req.nextUrl.searchParams);
  if ("error" in list) return NextResponse.json({ error: list.error }, { status: 500 });
  const { month, rows, fee } = list;

  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = addTable(
    wb,
    `Not paid ${month}`,
    [
      { header: "No.", width: 6 },
      { header: "Full name", width: 26 },
      { header: "Phone", width: 16 },
      { header: "Room", width: 10 },
      { header: "School", width: 14 },
      { header: "Grade", width: 12 },
      { header: "Status", width: 22 },
      { header: "Amount due", width: 13, money: true },
    ],
    rows.map((r, i) => [i + 1, r.full_name, r.phone ?? "", r.room, r.institution ?? "", r.grade ?? "", r.rejected ? REJECTED : UNPAID, fee ?? null]),
  );
  // Phone and room as text, so leading zeros stay.
  ws.getColumn(3).numFmt = "@";
  ws.getColumn(4).numFmt = "@";
  if (rows.length && fee) addTotalRow(ws, 2, [8]);

  return xlsxResponse(wb, `not-paid-${month}.xlsx`);
}
