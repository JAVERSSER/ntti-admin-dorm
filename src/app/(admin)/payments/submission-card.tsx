"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, BadgeCheck, Banknote, Check, ChevronLeft, ChevronRight, Copy, ExternalLink, ImageOff, Trash2, Undo2, X } from "lucide-react";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ReceiptActions, copyText } from "./receipt-actions";
import { Modal } from "@/components/ui/modal";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { cn } from "@/components/ui/cn";
import { deleteRejectedPayment, rejectExtraPayment, reviewSubmission } from "./actions";
import { formatUsd } from "@/lib/money";
import type { BoardRow } from "./payments-board";
import { useT } from "@/i18n/client";

export function amountLabel(s: BoardRow): string | null {
  return s.amount != null ? `${Number(s.amount).toFixed(2)} ${s.currency ?? "USD"}` : null;
}

/** Paid twice: reject this payment; the other approved one (kept) still counts, so the resident stays paid. */
export function RejectExtra({ row: s, kept }: { row: BoardRow; kept: BoardRow }) {
  const t = useT();
  return (
    <ConfirmAction
      action={() => rejectExtraPayment(s.id)}
      title={t("Reject this extra payment?")}
      description={t("Reject {reference} ({date}) and keep {kept} ({keptDate}). {name} stays paid for {month}. Refund the extra money yourself: rejecting here does not send it back.", {
        reference: s.reference,
        date: s.submittedAt,
        kept: kept.reference,
        keptDate: kept.submittedAt,
        name: s.student_name,
        month: s.forMonthLabel,
      })}
      confirmLabel={t("Reject this one")}
      confirmVariant="danger"
      variant="secondary"
    >
      <X className="h-4 w-4" /> {t("Reject this one")}
    </ConfirmAction>
  );
}

/** One payment in the grid. Clicking it opens the shared detail pop-up (PaymentDetail). */
export function SubmissionCard({ row: s, duplicate, onOpen }: { row: BoardRow; duplicate?: boolean; onOpen: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-surface text-left shadow-sm transition hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-slate-100">
        {s.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from Supabase Storage
          <img src={s.imageUrl} alt={t("Payment screenshot from {name}", { name: s.student_name })} loading="lazy" className="h-full w-full object-cover object-top transition group-hover:scale-[1.02]" />
        ) : s.payway_tran_id ? (
          <PaywayBadge amount={amountLabel(s)} />
        ) : s.manual_method || s.is_cash ? (
          <CashBadge amount={amountLabel(s)} method={s.manual_method ?? "cash"} />
        ) : (
          <div className="flex h-full items-center justify-center text-slate-400"><ImageOff className="h-8 w-8" /></div>
        )}
        <span className="absolute left-2 top-2 flex flex-col items-start gap-1">
          <StatusBadge status={s.status} />
          {s.is_late && <Badge tone="purple">{t("Late")}</Badge>}
          {duplicate && <Badge tone="orange">{t("Paid twice")}</Badge>}
        </span>
      </div>
      <div className="space-y-0.5 p-3">
        <p className="truncate font-semibold text-slate-900">{s.student_name}</p>
        <p className="truncate text-xs text-slate-600">{t("Room {room}", { room: s.room })} · {s.grade}</p>
        <p className="truncate text-xs text-slate-500">{s.institution}</p>
        <p className="truncate pt-1 text-xs font-medium text-blue-700 dark:text-blue-400">{t("For {month}", { month: s.forMonthLabel })}</p>
        {s.receipt_no && <p className="truncate font-mono text-[11px] text-slate-600">{t("Receipt no.")} {s.receipt_no}</p>}
        <p className="pt-1 text-[11px] text-slate-400">{s.submittedAt}</p>
      </div>
    </button>
  );
}

/**
 * The payment pop-up. Previous / Next (and the ← → keys) move through the payments of the
 * current tab without closing it; after Approve / Reject the board opens the next one.
 */
export function PaymentDetail({
  row: s,
  duplicate,
  kept,
  fee,
  position,
  total,
  prevImage,
  nextImage,
  onPrev,
  onNext,
  onClose,
}: {
  row: BoardRow;
  duplicate?: boolean;
  /** Paid twice: the other approved payment, which stays when this one is rejected. */
  kept?: BoardRow;
  /** Monthly fee from Settings (USD), or null when not set. */
  fee: number | null;
  /** 0-based index of this payment in the current tab. */
  position: number;
  total: number;
  /** Screenshots of the neighbours, loaded early so moving is instant. */
  prevImage?: string | null;
  nextImage?: string | null;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const amount = amountLabel(s);
  // ABA PayWay payments are confirmed by the bank. Screenshot uploads are reviewed by hand, and so is
  // an ABA payment still pending (PayWay received a different amount): approve or reject it, once.
  const abaReview = !!s.payway_tran_id && s.status === "pending";
  const reviewable = !s.payway_tran_id || abaReview;
  const who = { name: s.student_name, room: s.room };

  // Compare with the monthly fee (only when both are in USD).
  const isUsd = (s.currency ?? "USD").toUpperCase() === "USD";
  const paid = s.amount != null ? Number(s.amount) : null;
  const mismatch = fee != null && paid != null && Number.isFinite(paid) && isUsd && Math.abs(paid - fee) >= 0.005;

  // ← / → move between payments; not while typing or while a confirm pop-up is open on top.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      if (document.querySelectorAll("[data-modal], .select-layer").length > 1) return;
      const go = e.key === "ArrowLeft" ? onPrev : onNext;
      if (!go) return;
      e.preventDefault();
      go();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPrev, onNext]);

  // Warm the browser cache with the neighbours' screenshots.
  useEffect(() => {
    for (const src of [prevImage, nextImage]) if (src) new Image().src = src;
  }, [prevImage, nextImage]);

  const approve = (
    <ConfirmAction
      action={() => reviewSubmission(s.id, "approved", "")}
      title={t("Approve this payment?")}
      description={t("{name} · Room {room} will count as paid for {month}.", { ...who, month: s.forMonthLabel })}
      confirmLabel={t("Approve")}
      confirmVariant="success"
      variant="success"
    >
      <Check className="h-4 w-4" /> {t("Approve")}
    </ConfirmAction>
  );
  const reject = kept ? <RejectExtra row={s} kept={kept} /> : (
    <ConfirmAction
      action={(reason) => reviewSubmission(s.id, "rejected", reason ?? "")}
      title={t("Reject this payment?")}
      description={
        abaReview
          ? t("{name} · Room {room} will count as unpaid, and the resident is told to contact the office about a refund. Refund the money in ABA yourself: rejecting here does not send it back.", who)
          : t("{name} · Room {room} will count as unpaid. The reason is shown in the payment details.", who)
      }
      confirmLabel={t("Reject")}
      confirmVariant="danger"
      variant="secondary"
      requireReason
      reasonLabel={t("Why reject it?")}
    >
      <X className="h-4 w-4" /> {t("Reject")}
    </ConfirmAction>
  );
  const toPending = (
    <ConfirmAction
      action={() => reviewSubmission(s.id, "pending", "")}
      title={t("Move this payment back to pending?")}
      description={t("{name} · Room {room} will show as waiting review until you approve or reject it again.", who)}
      confirmLabel={t("Move back to pending")}
      variant="secondary"
    >
      <Undo2 className="h-4 w-4" /> {t("Move back to pending")}
    </ConfirmAction>
  );
  const remove = (
    <ConfirmAction
      action={deleteRejectedPayment.bind(null, s.id)}
      title={t("Delete this rejected payment?")}
      description={t("{name} · Room {room}. The payment and its screenshot are removed for good. A copy is kept in the audit log.", who)}
      confirmLabel={t("Delete")}
      confirmVariant="danger"
      variant="ghost-danger"
      requireReason
      reasonLabel={t("Why delete it?")}
    >
      <Trash2 className="h-4 w-4" /> {t("Delete")}
    </ConfirmAction>
  );
  // pending → Approve / Reject · rejected → Delete / Approve · approved upload → back to pending · PayWay → nothing.
  // Approved and paid twice (PayWay too) → reject this one, the other stays.
  // Keyed by payment, so a confirm pop-up never carries over to the next payment.
  const actions = !reviewable ? (kept ? reject : null) : s.status === "pending" ? (
    <>{reject}{approve}</>
  ) : s.status === "rejected" ? (
    <>{remove}{approve}</>
  ) : (
    <>{kept && reject}{toPending}</>
  );

  const navBtn =
    "inline-flex h-8 w-8 max-sm:h-10 max-sm:w-10 items-center justify-center rounded-lg border border-slate-200 bg-surface text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-40";
  const footer = (
    // Phones: ← 1 / 4 → across the top, then the actions on a full-width row, sharing it evenly.
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
        <button type="button" className={navBtn} onClick={onPrev} disabled={!onPrev} aria-label={t("Previous")} title={`${t("Previous")} (←)`}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="min-w-[3.5rem] text-center text-xs tabular-nums text-slate-500">
          {position + 1} / {total}
        </span>
        <button type="button" className={navBtn} onClick={onNext} disabled={!onNext} aria-label={t("Next")} title={`${t("Next")} (→)`}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      {actions && (
        <div className="flex flex-wrap justify-end gap-2 max-sm:w-full max-sm:flex-nowrap max-sm:[&>button]:h-auto max-sm:[&>button]:min-h-11 max-sm:[&>button]:flex-1 max-sm:[&>button]:whitespace-normal max-sm:[&>button]:px-3 max-sm:[&>button]:text-sm max-sm:[&>button]:leading-snug max-sm:[&_svg]:shrink-0">
          <Fragment key={s.id}>{actions}</Fragment>
        </div>
      )}
    </div>
  );

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`${s.student_name} — ${t("Room {room}", { room: s.room })}`}
      description={
        <span className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={s.status} />
          {s.is_late && <Badge tone="purple">{t("Late")}</Badge>}
          {duplicate && <Badge tone="orange">{t("Paid twice")}</Badge>}
        </span>
      }
      footer={footer}
    >
      <div className="grid gap-5 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        {/* Screenshot: framed, always fully visible (object-contain), never taller than the screen. */}
        <div className="relative flex h-[30vh] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 md:h-[min(calc(85vh-10rem),560px)]">
          {s.imageUrl ? (
            <>
              <a href={s.imageUrl} target="_blank" rel="noreferrer" className="flex h-full w-full items-center justify-center p-2" title={t("Open full size")}>
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                <img key={s.id} src={s.imageUrl} alt={t("Payment screenshot")} className="max-h-full max-w-full rounded-md object-contain shadow-sm" />
              </a>
              <a
                href={s.imageUrl}
                target="_blank"
                rel="noreferrer"
                className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-surface/90 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-md ring-1 ring-slate-200 backdrop-blur hover:bg-surface hover:text-blue-600"
              >
                {t("Open full size")} <ExternalLink className="h-3 w-3" />
              </a>
            </>
          ) : s.payway_tran_id ? (
            <div className="h-full w-full">
              <PaywayBadge amount={amount} />
            </div>
          ) : s.manual_method || s.is_cash ? (
            <div className="h-full w-full">
              <CashBadge amount={amount} method={s.manual_method ?? "cash"} />
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 text-slate-400">
              <ImageOff className="h-10 w-10" />
              <p className="text-sm">{t("Image not available.")}</p>
            </div>
          )}
        </div>

        {/* One card, read top to bottom: how much and for which month → who → what happened → IDs. */}
        <div className="flex min-w-0 flex-col divide-y divide-slate-200 self-start rounded-xl border border-slate-200">
          {/* 1. Amount and month, checked against the monthly fee. */}
          <section className={cn("rounded-t-xl px-4 py-4", mismatch && "bg-orange-50")}>
            <p className="text-xs text-slate-500">{amount ? t("Amount") : t("Expected")}</p>
            <p className={cn("text-3xl font-bold leading-tight tabular-nums", mismatch ? "text-orange-700 dark:text-orange-400" : "text-slate-900")}>
              {amount ?? (fee != null ? formatUsd(fee) : "—")}
            </p>
            <p className="mt-0.5 font-semibold text-blue-700 dark:text-blue-400">{t("For {month}", { month: s.forMonthLabel })}</p>
            {fee != null && (amount ? (
              <p className={cn("mt-2 flex items-center gap-1.5 text-sm", mismatch ? "font-medium text-orange-800 dark:text-orange-300" : "text-emerald-700 dark:text-emerald-400")}>
                {mismatch ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <Check className="h-4 w-4 shrink-0" />}
                {mismatch
                  ? t("Not the monthly fee: expected {fee}", { fee: formatUsd(fee) })
                  : isUsd
                    ? t("Matches the monthly fee ({fee})", { fee: formatUsd(fee) })
                    : t("Monthly fee: {fee}", { fee: formatUsd(fee) })}
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-500">{t("Check that the screenshot shows {fee}.", { fee: formatUsd(fee) })}</p>
            ))}
          </section>

          {/* 2. Who paid and how. */}
          <section className="px-4 py-3">
            <dl className="space-y-1.5 text-sm">
              <Row label={t("Studies")} value={[s.grade, s.institution].filter(Boolean).join(" · ") || "—"} />
              <Row label={t("Paid via")} value={paidVia(s, t)} />
              {s.receipt_no && <Row label={t("Receipt no.")} value={<span className="font-mono">{s.receipt_no}</span>} />}
              {s.is_late && <Row label={t("Late payment")} value={<span className="text-violet-700 dark:text-violet-400">{t("Paid after the last day to pay")}</span>} />}
            </dl>
          </section>

          {/* 3. What happened, in order. */}
          <section className="px-4 py-3">
            <ol className="space-y-3">
              <Step tone="slate" label={t("Submitted")} when={s.submittedAt} ago={timeAgo(s.created_at, t)} />
              {s.status === "pending" ? (
                <Step tone="amber" label={t("Waiting for review")} />
              ) : s.status === "rejected" ? (
                <Step tone="rose" label={t("Rejected")} when={s.reviewedAtLabel} ago={timeAgo(s.reviewed_at, t)} note={s.admin_note} />
              ) : s.payway_tran_id && !s.reviewedAtLabel ? (
                <Step tone="emerald" label={t("Confirmed by ABA PayWay")} note={s.admin_note} />
              ) : (
                <Step tone="emerald" label={t("Approved")} when={s.reviewedAtLabel} ago={timeAgo(s.reviewed_at, t)} note={s.admin_note} />
              )}
              {s.status === "pending" && s.admin_note && <Step tone="slate" label={t("Note")} note={s.admin_note} />}
            </ol>
          </section>

          {s.status === "approved" && (
            <section className="px-4 py-3">
              <p className="mb-2 text-xs text-slate-500">{t("Receipt")}</p>
              <ReceiptActions url={s.receiptUrl} />
            </section>
          )}

          {/* 4. IDs: out of the way until needed (e.g. to look a payment up in ABA). Keyed so it closes on the next payment. */}
          <details key={s.id} className="group px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 [&::-webkit-details-marker]:hidden">
              <ChevronRight className="h-4 w-4 transition group-open:rotate-90" />
              {t("Transaction details")}
            </summary>
            <dl className="mt-2 space-y-1">
              <IdRow label={t("Reference")} value={s.reference} />
              {s.payway_tran_id && <IdRow label={t("PayWay transaction")} value={s.payway_tran_id} />}
              {s.payway_apv && <IdRow label="APV" value={s.payway_apv} />}
            </dl>
          </details>
        </div>
      </div>
    </Modal>
  );
}

/** A label / value line in the "who and how" section. */
function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-slate-900">{value}</dd>
    </div>
  );
}

const DOT = { slate: "bg-slate-400", amber: "bg-amber-400", rose: "bg-rose-500", emerald: "bg-emerald-500" } as const;

/** One step of the payment's history: a coloured dot, what happened, when, and the admin's note. */
function Step({ tone, label, when, ago, note }: { tone: keyof typeof DOT; label: string; when?: string | null; ago?: string | null; note?: string | null }) {
  return (
    <li className="flex gap-3">
      <span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", DOT[tone])} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="font-medium text-slate-900">{label}</span>
          {when && <span className="text-xs tabular-nums text-slate-500">{when}{ago && <span className="text-slate-400"> · {ago}</span>}</span>}
        </p>
        {note && (
          <p
            className={cn("mt-1 line-clamp-4 whitespace-pre-wrap rounded-md px-2.5 py-1.5 text-sm", tone === "rose" ? "bg-red-50 text-red-800 dark:text-red-300" : "bg-slate-50 text-slate-700")}
            title={note}
          >
            {note}
          </p>
        )}
      </div>
    </li>
  );
}

/** A transaction ID on its own line, with a button to copy it. */
function IdRow({ label, value }: { label: string; value: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-3 text-sm">
      <dt className="w-28 shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 break-all font-mono text-[13px] text-slate-900">{value}</dd>
      <button
        type="button"
        onClick={async () => {
          if (await copyText(value)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }
        }}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        aria-label={t("Copy {label}", { label })}
        title={t(copied ? "Copied" : "Copy")}
      >
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

/** How the money came: ABA KHQR, a screenshot upload, or added by hand at the office. */
export function paidVia(s: BoardRow, t: ReturnType<typeof useT>): string {
  if (s.payway_tran_id) return "ABA KHQR";
  const method = s.manual_method ?? (s.is_cash ? "cash" : null);
  if (method === "cash") return t("Cash");
  if (method === "bank") return t("Bank transfer");
  if (method === "other") return t("Other");
  return t("Screenshot upload");
}

/** "2 hours ago", "yesterday"… in the admin's language. Only rendered in the pop-up (client side). */
function timeAgo(iso: string | null | undefined, t: ReturnType<typeof useT>): string | null {
  if (!iso) return null;
  const sec = (new Date(iso).getTime() - Date.now()) / 1000;
  if (!Number.isFinite(sec)) return null;
  const rtf = new Intl.RelativeTimeFormat(t.lang === "km" ? "km" : "en", { numeric: "auto" });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [["second", 60], ["minute", 60], ["hour", 24], ["day", 30], ["month", 12], ["year", Infinity]];
  let v = sec;
  for (const [unit, size] of steps) {
    if (Math.abs(v) < size) return rtf.format(Math.round(v), unit);
    v /= size;
  }
  return null;
}

/** Shown instead of a screenshot for a payment an admin added by hand (cash, bank transfer, other). */
function CashBadge({ amount, method }: { amount: string | null; method: "cash" | "bank" | "other" }) {
  const t = useT();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 bg-sky-50 p-4 text-center text-sky-800 dark:text-sky-300">
      <Banknote className="h-10 w-10" />
      <p className="text-sm font-semibold">{t(method === "cash" ? "Paid in cash" : method === "bank" ? "Paid by bank transfer" : "Paid (other)")}</p>
      {amount && <p className="text-lg font-bold">{amount}</p>}
      <p className="text-[11px] text-sky-700 dark:text-sky-400">{t(method === "cash" ? "Received at the office" : "Added by the office")}</p>
    </div>
  );
}

/** Shown instead of a screenshot for payments confirmed by ABA PayWay. */
function PaywayBadge({ amount }: { amount: string | null }) {
  const t = useT();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 bg-emerald-50 p-4 text-center text-emerald-800">
      <BadgeCheck className="h-10 w-10" />
      <p className="text-sm font-semibold">{t("Paid with ABA KHQR")}</p>
      {amount && <p className="text-lg font-bold">{amount}</p>}
      <p className="text-[11px] text-emerald-700 dark:text-emerald-400">{t("Confirmed by ABA PayWay")}</p>
    </div>
  );
}
