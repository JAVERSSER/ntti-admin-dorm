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
  // The student gets the preview page (/receipt/<ref>/view?sig=…): the receipt with a download
  // button. The image link itself also just shows the receipt; &download=1 saves it as a file.
  const viewUrl = url.replace(/^([^?]*)/, "$1/view");
  const downloadUrl = `${url}&download=1`;
  return (
    // Phones: the two buttons stacked, both full width and the same size; a long label wraps inside its button.
    <div className="flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-1 max-sm:[&>*]:h-auto max-sm:[&>*]:min-h-11 max-sm:[&>*]:whitespace-normal max-sm:[&>*]:px-2.5 max-sm:[&>*]:py-1.5 max-sm:[&>*]:text-sm max-sm:[&>*]:leading-snug max-sm:[&_svg]:shrink-0">
      {/* Same tab, no new window: the response is an attachment, so the browser just saves it
          and the admin page stays as it is. */}
      <a href={downloadUrl} className={buttonClasses("primary", size)}>
        <Download className="h-4 w-4" /> {t("Download receipt")}
      </a>
      <button
        type="button"
        className={buttonClasses("secondary", size)}
        onClick={async () => {
          if (await copyText(viewUrl)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } else {
            window.prompt(t("Copy this link"), viewUrl);
          }
        }}
      >
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {t(copied ? "Copied" : "Copy link for the resident")}
      </button>
    </div>
  );
}

/**
 * Copy text to the clipboard. navigator.clipboard only exists on https or localhost, so when
 * the admin is opened over plain http (e.g. http://192.168.x.x:3000) fall back to a hidden
 * textarea + execCommand("copy"), which still works there.
 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to the legacy way
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "0";
  ta.style.left = "0";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    ta.remove();
  }
}
