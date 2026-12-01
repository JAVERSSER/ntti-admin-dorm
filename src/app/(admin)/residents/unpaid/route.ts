import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { todayLocal } from "@/lib/format";
import { getPayMonth, isPickableMonth } from "@/lib/pay-month";
import { matchPayments, nameKey, type PayState, type SubmissionLite } from "@/lib/match";
import { monthlyFee } from "@/lib/money";
import type { DormResident } from "@/lib/types";

/** Text of the list. Edit here if the wording changes. */
const TEXT = {
  title: "បញ្ជីរាយនាមនិស្សិតមិនទាន់បង់ថ្លៃស្នាក់នៅ",
  month: "ប្រចាំខែ",
  year: "ឆ្នាំ",
  cols: ["ល.រ", "ឈ្មោះនិស្សិត", "បន្ទប់", "សាលារៀន", "ស្ថានភាព"],
  unpaid: "មិនទាន់បង់",
  rejected: "បង់ខុស / ត្រូវបដិសេធ",
  total: "សរុប",
  people: "នាក់",
  owed: "ប្រាក់ត្រូវបង់សរុប",
  printed: "កាលបរិច្ឆេទ",
  allPaid: "និស្សិតទាំងអស់បានបង់ប្រាក់រួចហើយ",
};

const KM_MONTHS = ["មករា", "កុម្ភៈ", "មីនា", "មេសា", "ឧសភា", "មិថុនា", "កក្កដា", "សីហា", "កញ្ញា", "តុលា", "វិច្ឆិកា", "ធ្នូ"];
const KM_DIGITS = "០១២៣៤៥៦៧៨៩";
const km = (s: string | number) => String(s).replace(/\d/g, (d) => KM_DIGITS[Number(d)]);

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const same = (value: string | null, filter: string) => (value ?? "").trim().toLowerCase() === filter.trim().toLowerCase();

/** Who counts as not paid: the same as the "Not paid" card on the Residents page (no payment, or rejected). */
const NOT_PAID: PayState[] = ["unpaid", "rejected"];

/**
 * Residents who have not paid for a month, on A4 pages ready for the browser's "Save as PDF",
 * to post in the residents' Telegram group. Also offers the same list as plain text to paste
 * straight into Telegram. Takes the Residents page's month and filters.
 */
export async function GET(req: NextRequest) {
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const monthParam = sp.get("month") ?? "";
  const payMonth = await getPayMonth();
  const month = isPickableMonth(monthParam, payMonth) ? monthParam : payMonth;
  const room = sp.get("room") ?? "";
  const school = sp.get("school") ?? "";
  const grade = sp.get("grade") ?? "";
  const degree = sp.get("degree") ?? "";
  const major = sp.get("major") ?? "";
  const q = nameKey(sp.get("q") ?? "");

  const supabase = await createClient();
  const [residentsRes, subsRes, fee, settingsRes] = await Promise.all([
    fetchAll<DormResident>(() => supabase.from("dorm_residents").select("*").eq("is_active", true).order("room").order("full_name").order("id")),
    fetchAll<SubmissionLite>(() =>
      supabase.from("payment_submissions").select("id, room, student_name, status, created_at, amount").eq("for_month", `${month}-01`).order("id"),
    ),
    monthlyFee(supabase),
    supabase.from("app_settings").select("dormitory_name").eq("id", 1).maybeSingle(),
  ]);
  const error = residentsRes.error ?? subsRes.error;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Match against every resident, so a payment is never credited to the wrong person because of a filter.
  const { result } = matchPayments(residentsRes.data, subsRes.data);

  const rows = residentsRes.data
    .filter((r) => {
      if (!NOT_PAID.includes(result.get(r.id)?.state ?? "unpaid")) return false;
      if (room && r.room !== room) return false;
      if (school && !same(r.institution, school)) return false;
      if (grade && !same(r.grade, grade)) return false;
      if (degree && !same(r.degree, degree)) return false;
      if (major && !same(r.major, major)) return false;
      if (q && !nameKey(r.full_name).includes(q)) return false;
      return true;
    })
    .sort((a, b) => a.room.localeCompare(b.room, "en", { numeric: true }) || a.full_name.localeCompare(b.full_name, "km"));

  const [y, m] = month.split("-").map(Number);
  const monthLabel = `${TEXT.month}${KM_MONTHS[m - 1]} ${TEXT.year}${km(y)}`;
  const [ty, tm, td] = todayLocal().split("-");
  const today = `${km(td)}/${km(tm)}/${km(ty)}`;
  const dorm = settingsRes.data?.dormitory_name ?? "";
  const owed = fee ? fee * rows.length : 0;
  const owedLabel = fee ? `$${owed.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "";
  const feeLabel = fee ? `$${fee.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "";

  // Rooms with several people get one room cell spanning their rows, so the list reads room by room.
  const roomSpan = new Map<string, number>();
  for (const r of rows) roomSpan.set(r.room, (roomSpan.get(r.room) ?? 0) + 1);
  const body = rows
    .map((r, i) => {
      const firstOfRoom = i === 0 || rows[i - 1].room !== r.room;
      const rejected = result.get(r.id)?.state === "rejected";
      return `<tr${firstOfRoom && i > 0 ? ' class="new-room"' : ""}>
  <td class="no">${km(i + 1)}</td>
  <td class="name">${esc(r.full_name)}</td>
  ${firstOfRoom ? `<td class="room" rowspan="${roomSpan.get(r.room)}">${esc(r.room)}</td>` : ""}
  <td class="school">${esc(r.institution ?? "")}</td>
  <td class="state${rejected ? " rejected" : ""}">${rejected ? TEXT.rejected : TEXT.unpaid}</td>
</tr>`;
    })
    .join("\n");

  // The same list as a Telegram message: one line per room.
  const byRoom = new Map<string, string[]>();
  for (const r of rows) (byRoom.get(r.room) ?? byRoom.set(r.room, []).get(r.room)!).push(r.full_name);
  const message = [
    `📢 ${TEXT.title}`,
    `${monthLabel}${dorm ? ` · ${dorm}` : ""}`,
    "",
    ...[...byRoom].map(([name, people]) => `🏠 ${name}: ${people.join(", ")}`),
    "",
    `${TEXT.total}: ${km(rows.length)} ${TEXT.people}${owedLabel ? ` · ${TEXT.owed}: ${owedLabel}` : ""}`,
  ].join("\n");
  const messageJson = JSON.stringify(message).replace(/</g, "\\u003c");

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

  .page { width: 210mm; min-height: 297mm; margin: 12px auto; padding: 16mm 16mm; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.15); }
  .dorm { text-align: center; font-size: 11pt; color: #333; }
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
  td.no, td.room, td.state { text-align: center; }
  td.room, td.school { font-family: Calibri, Arial, sans-serif; }
  td.no { font-size: 11pt; }
  td.room { font-size: 13pt; font-weight: 700; background: #f8fafc; }
  td.school { font-size: 9.5pt; }
  td.state { font-size: 10.5pt; color: #b91c1c; }
  td.state.rejected { color: #c2410c; }
  tr.new-room td { border-top: 2px solid #000; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  .foot { margin-top: 12px; text-align: right; font-size: 10.5pt; color: #333; }
  .empty { margin-top: 40px; text-align: center; font-size: 14pt; color: #15803d; }

  .toolbar { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 12px; padding: 10px 16px; background: #0f172a; color: #fff; font: 14px system-ui, sans-serif; }
  .toolbar textarea { width: min(420px, 100%); height: 38px; padding: 6px 8px; border-radius: 6px; border: 0; font: 13px "Battambang", system-ui, sans-serif; resize: vertical; }
  .toolbar button { padding: 8px 14px; border: 0; border-radius: 6px; background: #2563eb; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  .toolbar button.alt { background: #229ed9; }
  .toolbar .hint { opacity: .7; font-size: 12px; flex-basis: 100%; }

  @media print {
    html, body { background: #fff; }
    .toolbar { display: none; }
    .page { width: 210mm; min-height: 0; margin: 0; padding: 14mm 16mm; box-shadow: none; }
    th { background: #f1f5f9 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    td.room, .note { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
<div class="toolbar">
  <textarea id="note" placeholder="Note for residents (optional), e.g. សូមបង់ប្រាក់មុនថ្ងៃទី១០"></textarea>
  <button type="button" onclick="window.print()">Print / Save as PDF</button>
  <button type="button" class="alt" id="copy">Copy text for Telegram</button>
  <span class="hint">${rows.length} resident(s) not paid · In the print dialog choose “Save as PDF”, paper A4, margins “Default”. Then send the PDF to the Telegram group.</span>
</div>
<section class="page">
  ${dorm ? `<div class="dorm">${esc(dorm)}</div>` : ""}
  <div class="title">
    <div class="muol">${TEXT.title}</div>
    <div class="muol">${monthLabel}</div>
  </div>
  <div class="summary">
    <span>${TEXT.total}: <b>${km(rows.length)}</b> ${TEXT.people}${feeLabel ? ` × <span class="latin">${feeLabel}</span>` : ""}</span>
    ${owedLabel ? `<span>${TEXT.owed}: <b class="latin">${owedLabel}</b></span>` : ""}
  </div>
  <div class="note" id="note-out"></div>
  ${
    rows.length
      ? `<table>
    <colgroup><col style="width:8%"><col style="width:36%"><col style="width:12%"><col style="width:22%"><col style="width:22%"></colgroup>
    <thead><tr>${TEXT.cols.map((c) => `<th class="muol">${c}</th>`).join("")}</tr></thead>
    <tbody>
${body}
    </tbody>
  </table>`
      : `<div class="empty">✅ ${TEXT.allPaid}</div>`
  }
  <div class="foot">${TEXT.printed} ${today}</div>
</section>
<script>
  (function () {
    var base = ${messageJson};
    var note = document.getElementById("note");
    var out = document.getElementById("note-out");
    note.addEventListener("input", function () { out.textContent = note.value.trim(); });
    var btn = document.getElementById("copy");
    btn.addEventListener("click", function () {
      var text = base + (note.value.trim() ? "\\n\\n📝 " + note.value.trim() : "");
      function done() { btn.textContent = "Copied ✓"; setTimeout(function () { btn.textContent = "Copy text for Telegram"; }, 2000); }
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done, fallback);
      } else fallback();
      function fallback() {
        var t = document.createElement("textarea");
        t.value = text; document.body.appendChild(t); t.select();
        try { document.execCommand("copy"); done(); } finally { t.remove(); }
      }
    });
  })();
</script>
</body>
</html>`;

  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
