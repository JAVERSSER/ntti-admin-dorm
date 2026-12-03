"use client";

import { useSearchParams } from "next/navigation";
import { FileSpreadsheet, FileText, Sheet, UserX } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { useT } from "@/i18n/client";

const KEEP = ["room", "school", "grade", "degree", "major", "q", "show"];

/** Opens the official-style residents list (one room per page) with the page's current filters, ready to save as PDF. */
export function ExportPdfButton() {
  const t = useT();
  const params = useSearchParams();
  const sp = new URLSearchParams();
  for (const k of KEEP) {
    const v = params.get(k);
    if (v) sp.set(k, v);
  }
  const href = sp.size ? `/residents/print?${sp}` : "/residents/print";
  return (
    <a href={href} target="_blank" rel="noopener" className={buttonClasses("secondary")}>
      <FileText className="h-4 w-4" aria-hidden />
      {t("Export PDF")}
    </a>
  );
}

const KEEP_EXCEL = ["room", "q", "show"];

/** Downloads the student list as Excel (Setup → Residents), with the current room, search and moved-out filters. */
export function ExportExcelButton() {
  const t = useT();
  const params = useSearchParams();
  const sp = new URLSearchParams();
  for (const k of KEEP_EXCEL) {
    const v = params.get(k);
    if (v) sp.set(k, v);
  }
  const href = sp.size ? `/residents/export-excel?${sp}` : "/residents/export-excel";
  return (
    <a href={href} download className={buttonClasses("secondary")}>
      <FileSpreadsheet className="h-4 w-4" aria-hidden />
      {t("Export Excel")}
    </a>
  );
}

const KEEP_UNPAID = ["month", "room", "school", "grade", "degree", "major", "q"];

/**
 * The not-paid exports' query: the page's filters, and `month` (YYYY-MM), the month the page is showing.
 * Pass `month` so the export is always the month on screen (e.g. December when December is picked),
 * even when the address bar has no ?month=.
 */
function unpaidQuery(params: URLSearchParams | ReturnType<typeof useSearchParams>, month?: string): string {
  const sp = new URLSearchParams();
  for (const k of KEEP_UNPAID) {
    const v = params.get(k);
    if (v) sp.set(k, v);
  }
  if (month) sp.set("month", month);
  return sp.size ? `?${sp}` : "";
}

/** Opens the list of residents who have not paid for the chosen month, ready to save as PDF and send to the Telegram group. */
export function ExportUnpaidButton({ month }: { month?: string }) {
  const t = useT();
  const href = `/residents/unpaid${unpaidQuery(useSearchParams(), month)}`;
  return (
    <a href={href} target="_blank" rel="noopener" className={buttonClasses("secondary")}>
      <UserX className="h-4 w-4" aria-hidden />
      {t("Export unpaid")}
    </a>
  );
}

/** Downloads every resident for the chosen month as Excel, each with their pay status (paid, waiting review, not paid, rejected). */
export function ExportUnpaidExcelButton({ month }: { month?: string }) {
  const t = useT();
  const href = `/residents/unpaid-excel${unpaidQuery(useSearchParams(), month)}`;
  return (
    <a href={href} download className={buttonClasses("secondary")}>
      <Sheet className="h-4 w-4" aria-hidden />
      {t("Export pay status")}
    </a>
  );
}
