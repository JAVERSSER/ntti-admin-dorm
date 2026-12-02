import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { nameKey } from "@/lib/match";
import { todayLocal } from "@/lib/format";
import { RESIDENT_COLUMNS } from "@/lib/resident-csv";
import { ExcelJS, addTable, xlsxResponse } from "@/lib/xlsx";
import type { DormResident } from "@/lib/types";

export const runtime = "nodejs";

/** Column widths, in the order of RESIDENT_COLUMNS (same as the upload sample). */
const WIDTHS = [10, 26, 16, 20, 26, 10, 14, 36];

/** Search like Setup → Residents: name, room, or phone digits. */
function matches(r: DormResident, qRaw: string): boolean {
  const q = nameKey(qRaw);
  if (!q) return true;
  if (nameKey(r.full_name).includes(q) || r.room.toLowerCase().includes(qRaw.toLowerCase())) return true;
  const d = qRaw.replace(/\D/g, "");
  return d.length >= 3 && !!r.phone && r.phone.replace(/\D/g, "").includes(d);
}

/**
 * The student list as Excel, with the Setup → Residents filters (room, search, moved out).
 * The "Students" sheet has exactly the upload sample's columns, so the file can be edited and uploaded again.
 */
export async function GET(req: NextRequest) {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const room = sp.get("room") ?? "";
  const qRaw = (sp.get("q") ?? "").trim();
  const moved = sp.get("show") === "moved";

  const supabase = await createClient();
  const { data, error } = await fetchAll<DormResident>(() =>
    supabase.from("dorm_residents").select("*").eq("is_active", !moved).order("room").order("full_name").order("id"),
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data
    .filter((r) => (!room || r.room === room) && matches(r, qRaw))
    .sort((a, b) => a.room.localeCompare(b.room, "en", { numeric: true }) || a.full_name.localeCompare(b.full_name));

  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = addTable(
    wb,
    "Students",
    RESIDENT_COLUMNS.map((c, i) => ({ header: c, width: WIDTHS[i] })),
    rows.map((r) => RESIDENT_COLUMNS.map((c) => r[c] ?? "")),
  );
  // Keep values as text (room "001" and phone "012…" keep their leading zero).
  ws.columns.forEach((col) => (col.numFmt = "@"));

  return xlsxResponse(wb, `${moved ? "residents-moved-out" : "residents"}-${todayLocal()}.xlsx`);
}
