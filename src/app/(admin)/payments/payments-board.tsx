"use client";

import { useMemo, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronLeft, ChevronRight, Clock, Wallet, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/components/ui/cn";
import { PaymentDetail, SubmissionCard } from "./submission-card";
import { formatNumber } from "@/lib/format";
import { nameKey } from "@/lib/match";
import { formatUsd } from "@/lib/money";
import type { PaymentSubmission, SubmissionStatus } from "@/lib/types";
import { useT } from "@/i18n/client";

const PAGE_SIZE = 24;
/**
 * One tab per payment status, named like the status badges. Approved includes every ABA PayWay payment;
 * Waiting review and Rejected are screenshot uploads. Who has not paid at all is on the Residents page.
 */
type Tab = SubmissionStatus;
/** ?status= value for each tab. */
const TAB_PARAM: Record<Tab, string> = { approved: "approved", pending: "pending", rejected: "rejected" };

/**
 * Read ?status=, also accepting the old values ("notpaid" = the old Not paid tab, now Waiting review).
 * No (or an unknown) value → null: the board picks the default tab.
 */
function tabFromParam(v: string): Tab | null {
  if (v === "pending" || v === "notpaid") return "pending";
  if (v === "rejected") return "rejected";
  if (v === "approved") return "approved";
  return null;
}

const EMPTY: Record<Tab, { title: string; description: string }> = {
  approved: { title: "No payments yet", description: "No one has paid for {period} yet." },
  pending: { title: "Nothing to review", description: "No payment for {period} is waiting for review." },
  rejected: { title: "Nothing here", description: "No payment for {period} was rejected." },
};

export type BoardRow = PaymentSubmission & {
  imageUrl: string | null;
  forMonthLabel: string;
  submittedAt: string;
  reviewedAtLabel: string | null;
  /** Money this payment brought in (USD); 0 unless approved. */
  paid: number;
  /** Signed link to the receipt image (approved payments, when USER_APP_URL is set). */
  receiptUrl: string | null;
};

/**
 * Paid / Not paid tabs and paging run in the browser: the server sends every payment that
 * matches the month / room / search once, so switching tabs needs no page load.
 */
export function PaymentsBoard({
  rows,
  fee,
  periodLabel,
  filtered,
  toolbar,
}: {
  rows: BoardRow[];
  /** Monthly fee from Settings (USD), or null when it is not set. */
  fee: number | null;
  periodLabel: string;
  /** True when a room or search filter is set. */
  filtered: boolean;
  toolbar: ReactNode;
}) {
  const t = useT();
  const params = useSearchParams();
  const pathname = usePathname();
  const statusParam = params.get("status") ?? "";
  const pageParam = Number(params.get("page"));

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { approved: 0, pending: 0, rejected: 0 };
    for (const r of rows) c[r.status]++;
    return c;
  }, [rows]);

  // Default tab: Waiting review when something needs review, else Approved. It is chosen once per
  // month / room / search, so approving the last pending payment does not flip the tab under you.
  const filterKey = (() => {
    const sp = new URLSearchParams(params.toString());
    sp.delete("status");
    sp.delete("page");
    return sp.toString();
  })();
  const [defaultTab, setDefaultTab] = useState<{ key: string; tab: Tab }>(() => ({ key: filterKey, tab: counts.pending ? "pending" : "approved" }));
  if (defaultTab.key !== filterKey) setDefaultTab({ key: filterKey, tab: counts.pending ? "pending" : "approved" });
  const tab: Tab = tabFromParam(statusParam) ?? (defaultTab.key === filterKey ? defaultTab.tab : counts.pending ? "pending" : "approved");
  const collected = useMemo(() => rows.reduce((sum, r) => sum + r.paid, 0), [rows]);

  // Paid twice: the same student (room + name) has 2+ payments with money received for one month
  // (approved, or a PayWay payment waiting review because the amount differed).
  const duplicates = useMemo(() => {
    const groups = new Map<string, BoardRow[]>();
    for (const r of rows) {
      if (!(r.status === "approved" || (r.status === "pending" && r.payway_tran_id))) continue;
      const key = `${r.for_month}|${r.room.trim().toLowerCase()}|${nameKey(r.student_name)}`;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    const ids = new Set<string>();
    const people: { name: string; room: string; month: string; count: number }[] = [];
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      g.forEach((r) => ids.add(r.id));
      people.push({ name: g[0].student_name, room: g[0].room, month: g[0].forMonthLabel, count: g.length });
    }
    return { ids, people };
  }, [rows]);
  const visible = useMemo(() => rows.filter((r) => r.status === tab), [rows, tab]);

  // The open pop-up: which payment, and where it was in the tab. When it leaves the tab
  // (approved, rejected, deleted…) the payment now at that spot opens instead, so reviewing
  // moves straight on to the next one; the pop-up closes when the tab is empty.
  const [open, setOpen] = useState<{ id: string; index: number } | null>(null);
  let openIndex = open ? visible.findIndex((r) => r.id === open.id) : -1;
  if (open && openIndex === -1) {
    openIndex = Math.min(open.index, visible.length - 1);
    setOpen(openIndex >= 0 ? { id: visible[openIndex].id, index: openIndex } : null);
  }
  const openRow = openIndex >= 0 ? visible[openIndex] : null;
  const openAt = (i: number) => setOpen({ id: visible[i].id, index: i });

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const page = Number.isInteger(pageParam) && pageParam > 0 ? Math.min(pageParam, pages) : 1;
  const shown = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Update the address bar without asking the server for a new page.
  function go(next: { status?: Tab; page?: number }) {
    const sp = new URLSearchParams(params.toString());
    if (next.status !== undefined) {
      sp.set("status", TAB_PARAM[next.status]);
      sp.delete("page");
    }
    if (next.page !== undefined) {
      if (next.page > 1) sp.set("page", String(next.page));
      else sp.delete("page");
    }
    window.history.pushState(null, "", sp.size ? `${pathname}?${sp}` : pathname);
  }

  const from = visible.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(visible.length, page * PAGE_SIZE);
  const pageBtn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-surface px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:pointer-events-none disabled:opacity-50";

  return (
    <>
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("Approved")} value={formatNumber(counts.approved)} icon={<CheckCircle2 className="h-5 w-5" />} accent="green" hint={periodLabel} onClick={() => go({ status: "approved" })} selected={tab === "approved"} />
        <StatCard
          label={t("Waiting review")}
          value={formatNumber(counts.pending)}
          icon={<Clock className="h-5 w-5" />}
          accent="amber"
          hint={counts.pending ? t("Approve or reject these") : periodLabel}
          alert={counts.pending > 0}
          onClick={() => go({ status: "pending" })}
          selected={tab === "pending"}
        />
        <StatCard label={t("Rejected")} value={formatNumber(counts.rejected)} icon={<XCircle className="h-5 w-5" />} accent="red" hint={periodLabel} onClick={() => go({ status: "rejected" })} selected={tab === "rejected"} />
        <StatCard label={t("Collected")} value={formatUsd(collected)} icon={<Wallet className="h-5 w-5" />} accent="blue" hint={filtered ? t("Matching the filters") : t("Approved payments · {period}", { period: periodLabel })} />
      </div>

      {duplicates.people.length > 0 && (
        <div role="alert" className="mb-6 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800 dark:text-orange-300">
          <p className="font-semibold">
            {t(duplicates.people.length === 1 ? "{n} student paid more than once for the same month" : "{n} students paid more than once for the same month", { n: duplicates.people.length })}
          </p>
          <p className="mt-0.5 text-xs">{t("Refund the extra payment, or tell them it counts for another month. Their cards are marked Paid twice.")}</p>
          <ul className="mt-2 flex flex-wrap gap-2 text-xs">
            {duplicates.people.map((p) => (
              <li key={`${p.room}|${p.name}|${p.month}`} className="rounded-md bg-surface px-2 py-1 ring-1 ring-orange-200">
                <b>{p.name}</b> · {t("Room {room}", { room: p.room })} · {p.month} · ×{p.count}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Card>
        {/* Built on the server page (with a key there, so React does not warn in Card). */}
        {toolbar}

        {shown.length === 0 ? (
          !filtered ? (
            <EmptyState title={t(EMPTY[tab].title)} description={t(EMPTY[tab].description, { period: periodLabel })} />
          ) : (
            <EmptyState title={t("No payments found")} description={t("Try another tab or month, or clear the filters.")} />
          )
        ) : (
          <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {shown.map((r, i) => (
              <SubmissionCard key={r.id} row={r} duplicate={duplicates.ids.has(r.id)} onOpen={() => openAt((page - 1) * PAGE_SIZE + i)} />
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          <span>{t("Showing {from}–{to} of {total}", { from, to, total: visible.length })}</span>
          <div className="flex items-center gap-2">
            <button type="button" className={pageBtn} disabled={page <= 1} onClick={() => go({ page: page - 1 })}>
              <ChevronLeft className="h-3.5 w-3.5" /> {t("Previous")}
            </button>
            <span>{t("Page {page} / {pages}", { page, pages })}</span>
            <button type="button" className={cn(pageBtn)} disabled={page >= pages} onClick={() => go({ page: page + 1 })}>
              {t("Next")} <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </Card>

      {openRow && (
        <PaymentDetail
          row={openRow}
          duplicate={duplicates.ids.has(openRow.id)}
          fee={fee}
          position={openIndex}
          total={visible.length}
          prevImage={visible[openIndex - 1]?.imageUrl}
          nextImage={visible[openIndex + 1]?.imageUrl}
          onPrev={openIndex > 0 ? () => openAt(openIndex - 1) : undefined}
          onNext={openIndex < visible.length - 1 ? () => openAt(openIndex + 1) : undefined}
          onClose={() => {
            // Show the grid page of the payment that was open last.
            const p = Math.floor(openIndex / PAGE_SIZE) + 1;
            setOpen(null);
            if (p !== page) go({ page: p });
          }}
        />
      )}
    </>
  );
}
