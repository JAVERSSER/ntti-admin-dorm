"use client";

import { useMemo, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowDownCircle, CheckCircle2, ChevronLeft, ChevronRight, Clock, Coins, Hourglass, Wallet, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/components/ui/cn";
import { SubmissionCard } from "./submission-card";
import { formatNumber } from "@/lib/format";
import { formatUsd } from "@/lib/money";
import type { PaymentSubmission, SubmissionStatus } from "@/lib/types";
import { useT } from "@/i18n/client";

const PAGE_SIZE = 24;
/**
 * One tab per payment status, named like the status badges. Approved includes every ABA PayWay payment;
 * Waiting review and Rejected are screenshot uploads. Who has not paid at all is on the Residents page.
 */
type Tab = SubmissionStatus;
/** ?status= value for each tab; Approved is the default and has none. */
const TAB_PARAM: Record<Tab, string> = { approved: "", pending: "pending", rejected: "rejected" };

/** Read ?status=, also accepting the old values ("notpaid" = the old Not paid tab, now Waiting review). */
function tabFromParam(v: string): Tab {
  if (v === "pending" || v === "notpaid") return "pending";
  if (v === "rejected") return "rejected";
  return "approved";
}

const EMPTY: Record<Tab, { title: string; description: string }> = {
  approved: { title: "No payments yet", description: "No one has paid for {period} yet." },
  pending: { title: "Nothing to review", description: "No payment for {period} is waiting for review." },
  rejected: { title: "Nothing here", description: "No payment for {period} was rejected." },
};

export type MoneySummary = {
  /** Monthly fee from Settings; null when not set. */
  fee: number | null;
  due: number;
  collected: number;
  remaining: number;
  /** Resident-months not yet paid. */
  unpaidCount: number;
  residents: number;
  months: number;
  /** Money spent (Expenses page) in the same period; null when unavailable. */
  spent: number | null;
  /** The month filter value, so the Spent card opens the same period on the Expenses page. */
  monthParam: string;
};

export type BoardRow = PaymentSubmission & {
  imageUrl: string | null;
  forMonthLabel: string;
  submittedAt: string;
  reviewedAtLabel: string | null;
};

/**
 * Paid / Not paid tabs and paging run in the browser: the server sends every payment that
 * matches the month / room / search once, so switching tabs needs no page load.
 */
export function PaymentsBoard({
  rows,
  periodLabel,
  money,
  filtered,
  toolbar,
}: {
  rows: BoardRow[];
  periodLabel: string;
  money: MoneySummary;
  /** True when a room or search filter is set. */
  filtered: boolean;
  toolbar: ReactNode;
}) {
  const t = useT();
  const params = useSearchParams();
  const pathname = usePathname();
  const statusParam = params.get("status") ?? "";
  const tab = tabFromParam(statusParam);
  const pageParam = Number(params.get("page"));

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { approved: 0, pending: 0, rejected: 0 };
    for (const r of rows) c[r.status]++;
    return c;
  }, [rows]);
  const visible = useMemo(() => rows.filter((r) => r.status === tab), [rows, tab]);

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const page = Number.isInteger(pageParam) && pageParam > 0 ? Math.min(pageParam, pages) : 1;
  const shown = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Update the address bar without asking the server for a new page.
  function go(next: { status?: Tab; page?: number }) {
    const sp = new URLSearchParams(params.toString());
    if (next.status !== undefined) {
      if (TAB_PARAM[next.status]) sp.set("status", TAB_PARAM[next.status]);
      else sp.delete("status");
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
      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t("Total due")}
          value={money.fee ? formatUsd(money.due) : "—"}
          icon={<Coins className="h-5 w-5" />}
          accent="slate"
          hint={
            money.fee
              ? money.months > 1
                ? t("{n} residents × {fee} × {months} months", { n: formatNumber(money.residents), fee: formatUsd(money.fee), months: money.months })
                : t("{n} residents × {fee}", { n: formatNumber(money.residents), fee: formatUsd(money.fee) })
              : t("Set the monthly fee in Settings")
          }
        />
        <StatCard label={t("Collected")} value={formatUsd(money.collected)} icon={<Wallet className="h-5 w-5" />} accent="green" hint={periodLabel} />
        <StatCard
          label={t("Remaining")}
          value={money.fee ? formatUsd(money.remaining) : "—"}
          icon={<Hourglass className="h-5 w-5" />}
          accent="amber"
          hint={money.fee ? (money.unpaidCount ? t(money.months > 1 ? "{n} unpaid resident-months" : "{n} unpaid residents", { n: formatNumber(money.unpaidCount) }) : t("Everyone has paid")) : undefined}
        />
        <StatCard
          label={t("Spent")}
          value={money.spent == null ? "—" : formatUsd(money.spent)}
          icon={<ArrowDownCircle className="h-5 w-5" />}
          accent="red"
          href={`/expenses?month=${money.monthParam}`}
          hint={money.spent == null ? t("Expenses not set up yet") : t("Balance {amount}", { amount: formatUsd(money.collected - money.spent) })}
        />
      </div>
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label={t("Approved")} value={formatNumber(counts.approved)} icon={<CheckCircle2 className="h-5 w-5" />} accent="green" hint={periodLabel} onClick={() => go({ status: "approved" })} selected={tab === "approved"} />
        <StatCard
          label={t("Waiting review")}
          value={formatNumber(counts.pending)}
          icon={<Clock className="h-5 w-5" />}
          accent="amber"
          hint={counts.pending ? t("Approve or reject these") : periodLabel}
          onClick={() => go({ status: "pending" })}
          selected={tab === "pending"}
        />
        <StatCard label={t("Rejected")} value={formatNumber(counts.rejected)} icon={<XCircle className="h-5 w-5" />} accent="red" hint={periodLabel} onClick={() => go({ status: "rejected" })} selected={tab === "rejected"} />
      </div>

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
            {shown.map((r) => (
              <SubmissionCard
                key={r.id}
                submission={r}
                imageUrl={r.imageUrl}
                forMonth={r.forMonthLabel}
                submittedAt={r.submittedAt}
                reviewedAt={r.reviewedAtLabel}
              />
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
    </>
  );
}
