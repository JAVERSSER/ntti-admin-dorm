"use client";

import { Fragment, useEffect, type ReactNode } from "react";
import { AlertTriangle, BadgeCheck, Banknote, Check, ChevronLeft, ChevronRight, ExternalLink, ImageOff, Trash2, Undo2, X } from "lucide-react";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ReceiptActions } from "./receipt-actions";
import { Modal } from "@/components/ui/modal";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { cn } from "@/components/ui/cn";
import { deleteRejectedPayment, reviewSubmission } from "./actions";
import { formatUsd } from "@/lib/money";
import type { BoardRow } from "./payments-board";
import { useT } from "@/i18n/client";

function amountLabel(s: BoardRow): string | null {
  return s.amount != null ? `${Number(s.amount).toFixed(2)} ${s.currency ?? "USD"}` : null;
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
  const reject = (
    <ConfirmAction
      action={(reason) => reviewSubmission(s.id, "rejected", reason ?? "")}
      title={t("Reject this payment?")}
      description={
        abaReview
          ? t("{name} · Room {room} will count as not paid, and the student is told to contact the office about a refund. Refund the money in ABA yourself: rejecting here does not send it back.", who)
          : t("{name} · Room {room} will count as not paid. The reason is shown in the payment details.", who)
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
  // Keyed by payment, so a confirm pop-up never carries over to the next payment.
  const actions = !reviewable ? null : s.status === "pending" ? (
    <>{reject}{approve}</>
  ) : s.status === "rejected" ? (
    <>{remove}{approve}</>
  ) : (
    toPending
  );

  const navBtn =
    "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-surface text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-40";
  const footer = (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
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
      {actions && <div className="flex flex-wrap justify-end gap-2"><Fragment key={s.id}>{actions}</Fragment></div>}
    </div>
  );

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`${s.student_name} — ${t("Room {room}", { room: s.room })}`}
      description={<>{t("Reference")} <span className="font-mono font-semibold text-slate-700">{s.reference}</span></>}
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

        <div className="flex min-w-0 flex-col gap-3">
          {/* Summary: what this payment is for, how much (against the monthly fee), and where it stands. */}
          <div className={cn("rounded-xl border px-4 py-3", mismatch ? "border-orange-200 bg-orange-50" : "border-slate-200 bg-slate-50")}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-slate-500">{t("Paying for")}</p>
                <p className="truncate font-semibold text-blue-700 dark:text-blue-400">{s.forMonthLabel}</p>
              </div>
              <div className="min-w-0 text-right">
                <p className="text-xs text-slate-500">{amount ? t("Amount") : t("Expected")}</p>
                <p className={cn("truncate text-lg font-bold leading-tight tabular-nums", mismatch ? "text-orange-700 dark:text-orange-400" : "text-slate-900")}>
                  {amount ?? (fee != null ? formatUsd(fee) : "—")}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <StatusBadge status={s.status} />
                {s.is_late && <Badge tone="purple">{t("Late")}</Badge>}
                {duplicate && <Badge tone="orange">{t("Paid twice")}</Badge>}
              </div>
            </div>
            {fee != null && (amount ? (
              <p className={cn("mt-2 flex items-center gap-1.5 border-t pt-2 text-xs", mismatch ? "border-orange-200 font-medium text-orange-800 dark:text-orange-300" : "border-slate-200 text-slate-500")}>
                {mismatch ? <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> : <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                {mismatch
                  ? t("Not the monthly fee: expected {fee}", { fee: formatUsd(fee) })
                  : isUsd
                    ? t("Matches the monthly fee ({fee})", { fee: formatUsd(fee) })
                    : t("Monthly fee: {fee}", { fee: formatUsd(fee) })}
              </p>
            ) : (
              <p className="mt-2 border-t border-slate-200 pt-2 text-xs text-slate-500">{t("Check that the screenshot shows {fee}.", { fee: formatUsd(fee) })}</p>
            ))}
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-xl border border-slate-200 px-4 py-3">
            <Detail label={t("Student name")} value={s.student_name} wide />
            <Detail label={t("Room")} value={s.room} />
            <Detail label={t("Grade")} value={s.grade} />
            <Detail label={t("Student at")} value={s.institution} wide />
            <Detail label={t("Submitted")} value={s.submittedAt} wrap />
            <Detail label={t("Reviewed")} value={s.reviewedAtLabel ?? "—"} wrap />
            {s.receipt_no && <Detail label={t("Receipt no.")} value={<span className="font-mono">{s.receipt_no}</span>} />}
            {s.payway_tran_id && <Detail label={t("PayWay transaction")} value={<span className="break-all font-mono text-xs">{s.payway_tran_id}</span>} wrap />}
            {s.payway_apv && <Detail label="APV" value={<span className="break-all font-mono text-xs">{s.payway_apv}</span>} wrap />}
            {s.is_late && (
              <Detail
                label={t("Late payment")}
                value={<span className="text-violet-700 dark:text-violet-400">{t("Paid after the last day to pay")}</span>}
                wide
              />
            )}
          </dl>

          {s.status === "approved" && (
            <div className="rounded-xl border border-slate-200 px-4 py-3">
              <p className="mb-2 text-xs text-slate-500">{t("Receipt")}</p>
              <ReceiptActions url={s.receiptUrl} />
            </div>
          )}

          {s.admin_note && (
            <div className={s.status === "rejected" ? "rounded-xl border border-red-200 bg-red-50 p-3 text-sm" : "rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm"}>
              <p className={s.status === "rejected" ? "text-xs font-semibold uppercase tracking-wide text-red-700 dark:text-red-400" : "text-xs font-semibold uppercase tracking-wide text-slate-500"}>{t("Note")}</p>
              <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-slate-700" title={s.admin_note}>{s.admin_note}</p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** `wrap`: dates and IDs go onto a second line instead of being cut (on phones the time was hidden). */
function Detail({ label, value, wide, wrap }: { label: string; value: ReactNode; wide?: boolean; wrap?: boolean }) {
  return (
    <div className={wide ? "col-span-2 min-w-0" : "min-w-0"}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={cn("font-medium text-slate-900", wrap ? "break-words" : "truncate")} title={typeof value === "string" ? value : undefined}>{value}</dd>
    </div>
  );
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
