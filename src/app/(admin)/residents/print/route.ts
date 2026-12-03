import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { nameKey } from "@/lib/match";
import type { DormResident } from "@/lib/types";

/** Header text of the official list (បញ្ជីរាយនាមអ្នកស្នាក់នៅ). Edit here if the wording changes. */
const HEADER = {
  kingdom: "ព្រះរាជាណាចក្រកម្ពុជា",
  motto: "ជាតិ សាសនា ព្រះមហាក្សត្រ",
  institute: "វិទ្យាស្ថានជាតិបណ្តុះបណ្តាលបច្ចេកទេស",
  office: "ផ្នែករដ្ឋបាល និងហិរញ្ញវត្ថុ",
  title: "បញ្ជីរាយនាមអ្នកស្នាក់នៅ",
  yearPrefix: "ឆ្នាំសិក្សាថ្មី",
  room: "បន្ទប់លេខ",
  cols: ["ល.រ", "ឈ្មោះអ្នកស្នាក់នៅ", "លេខទូរស័ព្ទ", "សាលារៀន", "ឆ្នាំសិក្សា"],
};

const KM_DIGITS = "០១២៣៤៥៦៧៨៩";
const toKhmerDigits = (s: string | number) => String(s).replace(/\d/g, (d) => KM_DIGITS[Number(d)]);
const toLatinDigits = (s: string) => s.replace(/[០-៩]/g, (d) => String(KM_DIGITS.indexOf(d)));

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** "Year 3" / "ឆ្នាំទី៣" → "រៀនឆ្នាំទី៣", "C1" → "រៀន C1", "វគ្គខ្លី" → "រៀនវគ្គខ្លី", "រៀនចប់" stays. */
function gradeLabel(grade: string | null): string {
  const v = grade?.trim();
  if (!v) return "";
  const year = /^(?:year|ឆ្នាំទី|ឆ្នាំ)\s*([0-9០-៩]+)$/i.exec(v);
  if (year) return `រៀនឆ្នាំទី${toKhmerDigits(toLatinDigits(year[1]))}`;
  if (v.startsWith("រៀន")) return v;
  return /^[A-Za-z0-9]/.test(v) ? `រៀន ${v}` : `រៀន${v}`;
}

/** Default academic year: the new year starts in autumn, so from September on it is next year. */
function defaultYear(): number {
  const now = new Date(Date.now() + 7 * 3600_000); // Cambodia time
  return now.getUTCMonth() >= 8 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
}

const same = (value: string | null, filter: string) => (value ?? "").trim().toLowerCase() === filter.trim().toLowerCase();

/**
 * The residents list in the layout of the official paper list, one room per A4 page,
 * ready for the browser's "Save as PDF". Built from the database on every request, so newly
 * added residents are always included. Takes the same filters as the Residents page.
 */
export async function GET(req: NextRequest) {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // The pages are always Khmer (HEADER, official layout); the toolbar above them follows the admin's language.
  const t = await getT();
  const sp = req.nextUrl.searchParams;
  const room = sp.get("room") ?? "";
  const school = sp.get("school") ?? "";
  const grade = sp.get("grade") ?? "";
  const degree = sp.get("degree") ?? "";
  const major = sp.get("major") ?? "";
  const q = nameKey(sp.get("q") ?? "");
  const moved = sp.get("show") === "moved";
  const yearParam = Number(sp.get("year"));
  const year = Number.isInteger(yearParam) && yearParam >= 2000 && yearParam <= 2100 ? yearParam : defaultYear();

  const supabase = await createClient();
  const { data, error } = await fetchAll<DormResident>(() =>
    supabase.from("dorm_residents").select("*").eq("is_active", !moved).order("created_at").order("full_name").order("id"),
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data.filter((r) => {
    if (room && r.room !== room) return false;
    if (school && !same(r.institution, school)) return false;
    if (grade && !same(r.grade, grade)) return false;
    if (degree && !same(r.degree, degree)) return false;
    if (major && !same(r.major, major)) return false;
    if (q && !nameKey(r.full_name).includes(q)) return false;
    return true;
  });

  // Group by room; rooms in natural order (201, 202 … 301 … 406).
  const byRoom = new Map<string, DormResident[]>();
  for (const r of rows) (byRoom.get(r.room) ?? byRoom.set(r.room, []).get(r.room)!).push(r);
  const rooms = [...byRoom.keys()].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

  const yearHtml = `<span class="ay">${toKhmerDigits(year)}</span>`;
  const pages = rooms
    .map((name) => {
      const list = byRoom.get(name)!;
      const body = list
        .map(
          (r, i) => `<tr>
  <td class="no">${i + 1}</td>
  <td class="name">${esc(r.full_name)}</td>
  <td class="phone">${esc(r.phone ?? "")}</td>
  <td class="school">${esc(r.institution ?? "")}</td>
  <td class="grade">${esc(gradeLabel(r.grade))}</td>
</tr>`,
        )
        .join("\n");
      return `<section class="page">
  <div class="kingdom">
    <div class="muol">${HEADER.kingdom}</div>
    <div>${HEADER.motto}</div>
  </div>
  <div class="institute">
    <div class="muol">${HEADER.institute}</div>
    <div>${HEADER.office}</div>
  </div>
  <div class="title">
    <div class="muol">${HEADER.title}</div>
    <div class="muol">${HEADER.yearPrefix} ${yearHtml}</div>
  </div>
  <h2 class="room"><span class="muol">${HEADER.room}</span> <span class="latin">${esc(name)}</span></h2>
  <table>
    <colgroup><col style="width:7%"><col style="width:29%"><col style="width:19%"><col style="width:26%"><col style="width:19%"></colgroup>
    <thead><tr>${HEADER.cols.map((c) => `<th class="muol">${c}</th>`).join("")}</tr></thead>
    <tbody>
${body}
    </tbody>
  </table>
</section>`;
    })
    .join("\n");

  const total = rows.length;
  const html = `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${HEADER.title} ${toKhmerDigits(year)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Battambang:wght@400;700&family=Moul&display=swap" rel="stylesheet">
<style>
  /* Margin 0: the browser then has no room to print its own date / title / URL header and footer. */
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #e5e7eb; color: #000; }
  body { font-family: "Khmer OS Siemreap", "Battambang", "Khmer OS", sans-serif; font-size: 12pt; line-height: 1.6; }
  .muol { font-family: "Khmer OS Muol Light", "Moul", serif; font-weight: normal; }
  .latin { font-family: Calibri, Arial, sans-serif; }

  .page { width: 210mm; min-height: 297mm; margin: 12px auto; padding: 18mm 16mm; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.15); }
  .kingdom { text-align: center; }
  .kingdom .muol { font-size: 13pt; }
  .institute { margin-top: 26px; }
  .institute .muol { font-size: 11.5pt; }
  .title { margin-top: 18px; text-align: center; }
  .title .muol { font-size: 13pt; line-height: 2.1; }
  .room { margin: 14px 0 8px 10px; font-size: 16pt; font-weight: normal; }
  .room .latin { font-size: 17pt; }

  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #000; padding: 1px 6px; text-align: center; vertical-align: middle; }
  th { font-size: 11pt; padding: 4px 6px; }
  td { font-size: 12pt; height: 26px; }
  td.no { font-family: Calibri, Arial, sans-serif; font-size: 10.5pt; }
  td.phone { font-family: Calibri, Arial, sans-serif; font-size: 10.5pt; white-space: nowrap; }
  td.school { font-family: Calibri, Arial, sans-serif; font-size: 9pt; }
  tr { break-inside: avoid; }

  .toolbar { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 10px 16px; background: #0f172a; color: #fff; font: 14px system-ui, sans-serif; }
  .toolbar input { width: 90px; padding: 6px 8px; border-radius: 6px; border: 0; font: inherit; }
  .toolbar button { padding: 7px 14px; border: 0; border-radius: 6px; background: #2563eb; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  .toolbar .hint { opacity: .7; font-size: 12px; }
  .empty { max-width: 600px; margin: 60px auto; padding: 24px; background: #fff; border-radius: 8px; text-align: center; font-family: system-ui, sans-serif; }

  @media print {
    html, body { background: #fff; }
    .toolbar { display: none; }
    .page { width: 210mm; height: 297mm; min-height: 0; margin: 0; padding: 18mm 16mm; overflow: hidden; box-shadow: none; break-after: page; }
    .page:last-child { break-after: auto; }
  }
</style>
</head>
<body>
<div class="toolbar">
  <label>${esc(t("Academic year"))} <input id="year" type="number" min="2000" max="2100" value="${year}"></label>
  <button type="button" onclick="window.print()">${esc(t("Print / Save as PDF"))}</button>
  <span class="hint">${esc(t("{rooms} room(s) · {total} resident(s) · In the print dialog choose “Save as PDF”, paper A4, margins “Default”.", { rooms: rooms.length, total }))}</span>
</div>
${pages || `<div class="empty">${esc(t("No residents match these filters."))}</div>`}
<script>
  (function () {
    var d = "${KM_DIGITS}";
    var input = document.getElementById("year");
    input.addEventListener("input", function () {
      var v = String(input.value || "").replace(/[0-9]/g, function (c) { return d[+c]; });
      document.querySelectorAll(".ay").forEach(function (el) { el.textContent = v; });
      document.title = "${HEADER.title} " + v;
    });
  })();
</script>
</body>
</html>`;

  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
