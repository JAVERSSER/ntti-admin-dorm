"use client";

import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { useT } from "@/i18n/client";

/**
 * Download a payment's receipt (PNG from the student payment app), or copy its link to
 * send to the student (Telegram, SMS…). Without a link (USER_APP_URL not set), says why.
 */
export function ReceiptActions({ url, size = "sm" }: { url: string | null; size?: "sm" | "md" }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  if (!url) {
    return <p className="text-xs text-slate-500">{t("Receipts need USER_APP_URL in the admin app settings.")}</p>;
  }
  return (
    <div className="flex flex-wrap gap-2">
      <a href={url} target="_blank" rel="noreferrer" className={buttonClasses("primary", size)}>
        <Download className="h-4 w-4" /> {t("Download receipt")}
      </a>
      <button
        type="button"
        className={buttonClasses("secondary", size)}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            window.prompt(t("Copy this link"), url);
          }
        }}
      >
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {t(copied ? "Copied" : "Copy link for the student")}
      </button>
    </div>
  );
}
