import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { formatDateTime, formatMonth } from "@/lib/format";
import { formatUsd } from "@/lib/money";
import { qrSettled } from "@/lib/cleanup";
import { unconfirmedQrs } from "@/lib/unconfirmed-qrs";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { SortableTable } from "@/components/ui/sortable-table";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorNotice } from "@/components/ui/empty-state";
import { cn } from "@/components/ui/cn";
import { CheckWithAbaButton } from "./check-button";
import { getT } from "@/i18n/server";

export default async function UnconfirmedQrsPage({ searchParams }: PageProps<"/payments/unconfirmed">) {
  const sp = await searchParams;
  const showAll = sp.show === "all";
  const t = await getT();
  const { error, rows, needsCheck } = await unconfirmedQrs();
  const shown = showAll ? rows : needsCheck;
  const tab = "-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition";

  return (
    <>
      <PageHeader
        title={t("Unconfirmed QRs")}
        back={{ href: "/payments", label: t("Payments") }}
        description={t("Payment QRs that expired before anyone saw them paid. A student may have paid and closed the page: check them with ABA, and any paid one is recorded as a payment.")}
        actions={needsCheck.length > 0 && <CheckWithAbaButton variant="primary" tranIds={needsCheck.slice(0, 100).map((q) => q.tran_id)} label={t(needsCheck.length > 100 ? "Check 100 with ABA" : "Check all with ABA")} />}
      />
      {error && (
        <div className="mb-6">
          <ErrorNotice message={/last_checked_at/.test(error.message) ? t("Run the database migration 20261201300000_payway_last_checked.sql first.") : error.message} />
        </div>
      )}

      <Card>
        <div role="tablist" className="flex gap-1 border-b border-slate-100 px-4 pt-3">
          <Link href="/payments/unconfirmed" role="tab" aria-selected={!showAll} className={cn(tab, !showAll ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800")}>
            {t("Needs check")} <span className="rounded-full bg-slate-100 px-1.5 text-xs tabular-nums">{needsCheck.length}</span>
          </Link>
          <Link href="/payments/unconfirmed?show=all" role="tab" aria-selected={showAll} className={cn(tab, showAll ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800")}>
            {t("All expired")} <span className="rounded-full bg-slate-100 px-1.5 text-xs tabular-nums">{rows.length}</span>
          </Link>
        </div>

        {shown.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-6 w-6" />}
            title={t("Nothing to check")}
            description={t("Every expired QR was checked with ABA at least a day after it expired, and none was paid.")}
          />
        ) : (
          <SortableTable
            columns={[
              { label: t("Expired"), sortable: true, width: "10.5rem" },
              { label: t("Name"), sortable: true },
              { label: t("Room"), sortable: true, width: "6rem" },
              { label: t("For month"), sortable: true, width: "9rem" },
              { label: t("Amount"), sortable: true, width: "7rem", className: "text-right", cellClassName: "text-right tabular-nums" },
              { label: t("Last checked"), sortable: true, width: "12rem" },
              { label: t("Actions"), width: "10rem", noClip: true, className: "text-right" },
            ]}
            rows={shown.map((q) => {
              const settled = qrSettled(q);
              return {
                key: q.tran_id,
                values: [q.expires_at, q.student_name, q.room, q.for_month, Number(q.amount), q.last_checked_at ?? ""],
                cells: [
                  t.date(formatDateTime(q.expires_at)),
                  <div key="n">
                    <div className="font-medium text-slate-900">{q.student_name}</div>
                    <div className="font-mono text-xs text-slate-500">{q.tran_id}</div>
                  </div>,
                  q.room,
                  t.date(formatMonth(q.for_month)),
                  `${formatUsd(Number(q.amount))}${q.currency !== "USD" ? ` ${q.currency}` : ""}`,
                  <div key="c">
                    {q.last_checked_at ? <div>{t.date(formatDateTime(q.last_checked_at))}</div> : null}
                    <Badge tone={settled ? "gray" : q.last_checked_at ? "yellow" : "red"}>
                      {t(settled ? "Checked: not paid" : q.last_checked_at ? "Check again" : "Never checked")}
                    </Badge>
                  </div>,
                  <div key="a" className="flex justify-end">
                    <CheckWithAbaButton tranIds={[q.tran_id]} />
                  </div>,
                ],
              };
            })}
          />
        )}
      </Card>
    </>
  );
}
