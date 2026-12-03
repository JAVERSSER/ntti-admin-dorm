import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { todayLocal } from "@/lib/format";
import { loadUnpaid } from "@/lib/unpaid-residents";

/** Text of the list. Edit here if the wording changes. */
const TEXT = {
  title: "បញ្ជីរាយនាមអ្នកស្នាក់នៅមិនទាន់បង់ថ្លៃអន្តេវាសិកដ្ឋាន",
  month: "ប្រចាំខែ",
  year: "ឆ្នាំ",
  cols: ["ល.រ", "ឈ្មោះអ្នកស្នាក់នៅ", "សាលារៀន", "ស្ថានភាព"],
  room: "បន្ទប់",
  unpaid: "មិនទាន់បង់",
  rejected: "បង់ខុស / ត្រូវបដិសេធ",
  total: "សរុប",
  people: "នាក់",
  printed: "កាលបរិច្ឆេទ",
  allPaid: "អ្នកស្នាក់នៅទាំងអស់បានបង់ប្រាក់រួចហើយ",
};

/** How many rooms go on one A4 page. */
const ROOMS_PER_PAGE = 2;

const KM_MONTHS = ["មករា", "កុម្ភៈ", "មីនា", "មេសា", "ឧសភា", "មិថុនា", "កក្កដា", "សីហា", "កញ្ញា", "តុលា", "វិច្ឆិកា", "ធ្នូ"];
const KM_DIGITS = "០១២៣៤៥៦៧៨៩";
const km = (s: string | number) => String(s).replace(/\d/g, (d) => KM_DIGITS[Number(d)]);

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Residents who have not paid for a month, on A4 pages ready for the browser's "Save as PDF",
 * to post in the residents' Telegram group. Takes the Residents page's month and filters.
 */
export async function GET(req: NextRequest) {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const list = await loadUnpaid(req.nextUrl.searchParams);
  if ("error" in list) return NextResponse.json({ error: list.error }, { status: 500 });
  const { month, rows } = list;
  // The pages are always Khmer (TEXT); the toolbar above them follows the admin's language.
  const t = await getT();

  const [y, m] = month.split("-").map(Number);
  const monthLabel = `${TEXT.month}${KM_MONTHS[m - 1]} ${TEXT.year}${km(y)}`;
  const [ty, tm, td] = todayLocal().split("-");
  const today = `${km(td)}/${km(tm)}/${km(ty)}`;

  // Group by room (rows already come sorted by room), then put a few rooms on each page.
  const rooms: { room: string; people: typeof rows }[] = [];
  for (const r of rows) {
    const last = rooms[rooms.length - 1];
    if (last && last.room === r.room) last.people.push(r);
    else rooms.push({ room: r.room, people: [r] });
  }
  const pages: (typeof rooms)[] = [];
  for (let i = 0; i < rooms.length; i += ROOMS_PER_PAGE) pages.push(rooms.slice(i, i + ROOMS_PER_PAGE));

  let no = 0;
  const roomBlock = ({ room, people }: (typeof rooms)[number]) => `<div class="room-block">
    <div class="room-head"><span class="muol">${TEXT.room}</span> <span class="room-name">${esc(room)}</span><span class="count">${km(people.length)} ${TEXT.people}</span></div>
    <table>
      <colgroup><col style="width:9%"><col style="width:41%"><col style="width:26%"><col style="width:24%"></colgroup>
      <thead><tr>${TEXT.cols.map((c) => `<th class="muol">${c}</th>`).join("")}</tr></thead>
      <tbody>
${people
  .map(
    (r) => `<tr>
  <td class="no">${km(++no)}</td>
  <td class="name">${esc(r.full_name)}</td>
  <td class="school">${esc(r.institution ?? "")}</td>
  <td class="state${r.rejected ? " rejected" : ""}">${r.rejected ? TEXT.rejected : TEXT.unpaid}</td>
</tr>`,
  )
  .join("\n")}
      </tbody>
    </table>
  </div>`;

  const header = `<div class="title">
    <div class="muol">${TEXT.title}</div>
    <div class="muol">${monthLabel}</div>
  </div>`;
  const pageCount = Math.max(pages.length, 1);
  const pageFoot = (i: number) =>
    `<div class="foot"><span>${TEXT.printed} ${today}</span><span>${km(i + 1)}/${km(pageCount)}</span></div>`;
  const pagesHtml = pages.length
    ? pages
        .map(
          (group, i) => `<section class="page">
  ${header}
  ${
    i === 0
      ? `<div class="summary"><span>${TEXT.total}: <b>${km(rows.length)}</b> ${TEXT.people} · ${km(rooms.length)} ${TEXT.room}</span></div>
  <div class="note" id="note-out"></div>`
      : ""
  }
  ${group.map(roomBlock).join("\n  ")}
  ${pageFoot(i)}
</section>`,
        )
        .join("\n")
    : `<section class="page">
  ${header}
  <div class="note" id="note-out"></div>
  <div class="empty">✅ ${TEXT.allPaid}</div>
  ${pageFoot(0)}
</section>`;

  const html = `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TEXT.title} ${monthLabel}</title>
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

  .page { position: relative; width: 210mm; min-height: 297mm; margin: 12px auto; padding: 16mm 16mm 22mm; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.15); }
  .title { margin-top: 6px; text-align: center; }
  .title .muol { font-size: 14pt; line-height: 2.1; color: #b91c1c; }
  .summary { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 16px; margin: 10px 0 8px; font-size: 11pt; }
  .summary b { color: #b91c1c; }
  .note { margin: 0 0 10px; padding: 8px 12px; border-left: 4px solid #b91c1c; background: #fef2f2; white-space: pre-wrap; font-size: 11.5pt; }
  .note:empty { display: none; }

  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #000; padding: 2px 6px; vertical-align: middle; }
  th { font-size: 10.5pt; padding: 4px 6px; background: #f1f5f9; text-align: center; }
  td { font-size: 12pt; height: 28px; }
  td.no, td.state { text-align: center; }
  td.school { font-family: Calibri, Arial, sans-serif; }
  td.no { font-size: 11pt; }
  .room-block { margin-top: 14px; break-inside: avoid; }
  .room-head { display: flex; align-items: baseline; gap: 8px; padding: 4px 10px; background: #f1f5f9; border: 1px solid #000; border-bottom: 0; }
  .room-head .muol { font-size: 11pt; }
  .room-head .room-name { font-family: Calibri, Arial, sans-serif; font-size: 15pt; font-weight: 700; }
  .room-head .count { margin-left: auto; font-size: 11pt; color: #b91c1c; }
  td.school { font-size: 9.5pt; }
  td.state { font-size: 10.5pt; color: #b91c1c; }
  td.state.rejected { color: #c2410c; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  .foot { position: absolute; left: 16mm; right: 16mm; bottom: 10mm; display: flex; justify-content: space-between; font-size: 10.5pt; color: #333; }
  .empty { margin-top: 40px; text-align: center; font-size: 14pt; color: #15803d; }

  .toolbar { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 10px 12px; padding: 10px 16px; background: #0f172a; color: #fff; font: 14px system-ui, sans-serif; }
  .toolbar textarea { width: min(420px, 100%); height: 38px; padding: 6px 8px; border-radius: 6px; border: 0; font: 13px "Battambang", system-ui, sans-serif; resize: vertical; }
  .toolbar button { height: 38px; padding: 0 14px; white-space: nowrap; border: 0; border-radius: 6px; background: #2563eb; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  .toolbar .hint { opacity: .7; font-size: 12px; flex-basis: 100%; }

  @media print {
    html, body { background: #fff; }
    .toolbar { display: none; }
    .page { width: 210mm; height: 297mm; min-height: 0; margin: 0; padding: 14mm 16mm 20mm; overflow: hidden; box-shadow: none; break-after: page; }
    .page:last-of-type { break-after: auto; }
    th { background: #f1f5f9 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .room-head, .note { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
<div class="toolbar">
  <textarea id="note" placeholder="${esc(t("Note for residents (optional), e.g. {example}", { example: "សូមបង់ប្រាក់មុនថ្ងៃទី១០" }))}"></textarea>
  <button type="button" onclick="window.print()">${esc(t("Save as PDF"))}</button>
  <span class="hint">${esc(t("{n} resident(s) unpaid · In the print dialog choose “Save as PDF”, paper A4, margins “Default”. Then send the PDF to the Telegram group.", { n: rows.length }))}</span>
</div>
${pagesHtml}
<script>
  (function () {
    var note = document.getElementById("note");
    var out = document.getElementById("note-out");
    note.addEventListener("input", function () { out.textContent = note.value.trim(); });
  })();
</script>
</body>
</html>`;

  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
