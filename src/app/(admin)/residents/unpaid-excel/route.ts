import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { loadUnpaid } from "@/lib/unpaid-residents";
import type { PayState } from "@/lib/match";
import { ExcelJS, addTable, addTotalRow, xlsxResponse } from "@/lib/xlsx";

export const runtime = "nodejs";

/** English keys, shown in the admin's language (in Khmer the same wording as the not-paid PDF). */
const STATUS: Record<PayState, string> = {
  paid: "Paid",
  pending: "Waiting for review",
  unpaid: "Unpaid",
  rejected: "Wrong payment / rejected",
};

/**
 * Every active resident for a month, as Excel (the Overview's "Export pay status"), with the page's
 * month and filters: one row per student with their pay status, and what they still owe.
 */
export async function GET(req: NextRequest) {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const list = await loadUnpaid(req.nextUrl.searchParams, { all: true });
  if ("error" in list) return NextResponse.json({ error: list.error }, { status: 500 });
  const { month, rows, fee } = list;

  const t = await getT();
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = addTable(
    wb,
    t("Residents {month}", { month: t.digits(month) }),
    [
      { header: t("No."), width: 6 },
      { header: t("Full name"), width: 26 },
      { header: t("Phone"), width: 16 },
      { header: t("Room"), width: 10 },
      { header: t("School"), width: 14 },
      { header: t("Grade"), width: 12 },
      { header: t("Status"), width: 22 },
      { header: t("Amount due"), width: 13, money: true },
    ],
    rows.map((r, i) => [i + 1, r.full_name, r.phone ?? "", r.room, r.institution ?? "", r.grade ?? "", t(STATUS[r.state]), r.state === "paid" ? 0 : (fee ?? null)]),
  );
  // Phone and room as text, so leading zeros stay.
  ws.getColumn(3).numFmt = "@";
  ws.getColumn(4).numFmt = "@";
  if (rows.length && fee) addTotalRow(ws, 2, [8], t("Total"));

  return xlsxResponse(wb, `residents-${month}.xlsx`);
}
