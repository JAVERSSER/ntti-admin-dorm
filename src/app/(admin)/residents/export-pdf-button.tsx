"use client";

import { useSearchParams } from "next/navigation";
import { FileText, UserX } from "lucide-react";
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

const KEEP_UNPAID = ["month", "room", "school", "grade", "degree", "major", "q"];

/** Opens the list of residents who have not paid for the chosen month, ready to save as PDF and send to the Telegram group. */
export function ExportUnpaidButton() {
  const t = useT();
  const params = useSearchParams();
  const sp = new URLSearchParams();
  for (const k of KEEP_UNPAID) {
    const v = params.get(k);
    if (v) sp.set(k, v);
  }
  const href = sp.size ? `/residents/unpaid?${sp}` : "/residents/unpaid";
  return (
    <a href={href} target="_blank" rel="noopener" className={buttonClasses("secondary")}>
      <UserX className="h-4 w-4" aria-hidden />
      {t("Export not paid")}
    </a>
  );
}
