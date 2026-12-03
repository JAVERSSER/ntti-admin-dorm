"use client";

import { useMemo, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, LogIn, LogOut, Trash2, UserX } from "lucide-react";
import { formatDate } from "@/lib/format";
import { nameKey, type PayState } from "@/lib/match";
import { formatUsd } from "@/lib/money";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/components/ui/cn";
import { SortableTable } from "@/components/ui/sortable-table";
import { EmptyState } from "@/components/ui/empty-state";
import { PAGE_SIZE } from "@/components/ui/page-size";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { ResidentFormButton, type ResidentFormOptions } from "./resident-form";
import { deleteResident, setResidentActive } from "./actions";
import type { DormResident } from "@/lib/types";
import { useT } from "@/i18n/client";

const STATES: Record<PayState, { label: string; tone: "green" | "yellow" | "red" | "gray" }> = {
  paid: { label: "Paid", tone: "green" },
  pending: { label: "Waiting for review", tone: "yellow" },
  rejected: { label: "Rejected", tone: "red" },
  unpaid: { label: "Unpaid", tone: "gray" },
};

/**
 * Payment filter values, also used by the stat cards: "notpaid" = no payment sent,
 * "rejected" = sent but rejected.
 */
const PAY_FILTERS = [
  { value: "paid", label: "Paid" },
  { value: "pending", label: "Waiting for review" },
  { value: "notpaid", label: "Unpaid" },
  { value: "rejected", label: "Rejected" },
  // Not a tab: Not paid + Rejected together, used by the Overview page's "Unpaid" links.
  { value: "owing", label: "Unpaid" },
] as const;
type PayFilter = (typeof PAY_FILTERS)[number]["value"] | "";

function payMatches(r: ResidentRow, pay: PayFilter): boolean {
  if (pay === "notpaid") return r.state === "unpaid";
  if (pay === "owing") return r.state === "unpaid" || r.state === "rejected";
  return r.state === pay;
}

export type ResidentRow = DormResident & {
  /** Payment state for the month; null for moved-out residents. */
  state: PayState | null;
  /** When the matching screenshot was sent, already formatted. */
  submittedAt: string | null;
  /** Room the screenshot was sent as, when it differs from the resident's room. */
  sentAsRoom: string | null;
  /** Money received for the month (USD). */
  paid: number;
  /** Money still owed for the month (USD); 0 when no fee is set or moved out. */
  remaining: number;
};

/**
 * Cards and filters run in the browser: the server sends every resident with their
 * payment state for the month once, so clicking a card or changing a filter needs no page load.
 */
export function ResidentsBoard({
  rows,
  periodLabel,
  formOptions,
  notice,
}: {
  rows: ResidentRow[];
  periodLabel: string;
  formOptions: ResidentFormOptions;
  /** Shown between the cards and the table. */
  notice?: ReactNode;
}) {
  const t = useT();
  const params = useSearchParams();
  const pathname = usePathname();
  const payParam = params.get("pay") ?? "";
  const pay: PayFilter = PAY_FILTERS.some((f) => f.value === payParam) ? (payParam as PayFilter) : "";
  const showMoved = params.get("show") === "moved";
  const qRaw = (params.get("q") ?? "").trim();
  const q = nameKey(qRaw);

  const active = useMemo(() => rows.filter((r) => r.is_active), [rows]);
  const moved = useMemo(() => rows.filter((r) => !r.is_active), [rows]);

  // Rows in the current tab that match the search box (name, or room number).
  const base = useMemo(() => {
    const roomQ = qRaw.toLowerCase();
    return (showMoved ? moved : active).filter((r) => {
      if (q && !nameKey(r.full_name).includes(q) && !r.room.toLowerCase().includes(roomQ)) return false;
      if (pay && !showMoved && !payMatches(r, pay)) return false;
      return true;
    });
  }, [active, moved, showMoved, q, qRaw, pay]);

  const visible = base;

  // Update the address bar without asking the server for a new page. Replace, not push:
  // Back (or a trackpad swipe) goes straight to the previous page, not through every filter clicked.
  function chooseView(next: PayFilter | "moved") {
    const sp = new URLSearchParams(params.toString());
    sp.delete("pay");
    sp.delete("show");
    if (next === "moved") sp.set("show", "moved");
    else if (next) sp.set("pay", next);
    window.history.replaceState(null, "", sp.size ? `${pathname}?${sp}` : pathname);
  }
  const choosePay = (next: PayFilter) => chooseView(next);

  const onList = !showMoved;
  // Overview's "Unpaid" link uses "owing" (no payment or rejected); older links may say "notpaid".
  const notPaidOn = onList && (pay === "owing" || pay === "notpaid");
  const paidOn = onList && pay === "paid";
  // Desktop only (1024px and up): on phones and tablets the search box gets the whole row.
  const toggle = "hidden h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition lg:inline-flex";
  const payButtons = (
    <>
      <button
        type="button"
        aria-pressed={paidOn}
        onClick={() => choosePay(paidOn ? "" : "paid")}
        className={cn(toggle, paidOn ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:text-emerald-300" : "border-slate-300 bg-surface text-slate-700 hover:bg-slate-50")}
      >
        <CheckCircle2 className="h-4 w-4" /> {t("Paid")}
      </button>
      <button
        type="button"
        aria-pressed={notPaidOn}
        onClick={() => choosePay(notPaidOn ? "" : "owing")}
        className={cn(toggle, notPaidOn ? "border-red-500 bg-red-50 text-red-700 dark:text-red-400" : "border-slate-300 bg-surface text-slate-700 hover:bg-slate-50")}
      >
        <UserX className="h-4 w-4" /> {t("Unpaid")}
      </button>
    </>
  );
  return (
    <>
      {notice}

      <Card>
        <FilterBar
          local
          searchPlaceholder={t("Search name or room…")}
          actions={payButtons}
        />

        {visible.length === 0 ? (
          <EmptyState title={t("No residents found")} description={t("Try another filter, or add residents.")} />
        ) : (
          <>
          {/* Phones: one card per resident, like the payment cards, 20 at a time.
              New filters / search (a new address) start again from the first 20. */}
          <PhoneResidents key={params.toString()} rows={visible} periodLabel={periodLabel} formOptions={formOptions} />
          <div className="hidden md:block">
          {/* 50 rows at a time: every row has three action buttons, so hundreds at once make each filter click slow.
              A new filter (a new address) starts again from the first rows. */}
          <SortableTable
            pageSize={50}
            pageKey={params.toString()}
            cards={false}
            columns={[
              { label: t("Room"), sortable: true, width: "5.5rem", cellClassName: "font-semibold text-slate-900" },
              { label: t("Name"), sortable: true },
              { label: t("Degree / Major / Grade"), sortable: true },
              { label: t("School"), sortable: true, width: "7rem" },
              { label: t("Created date"), sortable: true, width: "8.5rem" },
              { label: `${periodLabel} · ${t("Paid / Unpaid")}`, sortable: true, width: "10rem", className: "text-right", cellClassName: "text-right tabular-nums" },
              // Three 2rem icon buttons + 2 gaps + cell padding = 8.5rem.
              { label: t("Actions"), width: "8.5rem", noClip: true, className: "text-right" },
            ]}
            rows={visible.map((r) => {
              const st = r.state ? STATES[r.state] : null;
              return {
                key: r.id,
                values: [r.room, r.full_name, r.major ?? [r.degree, r.grade].filter(Boolean).join(" "), r.institution, r.created_at, r.is_active ? r.remaining : -1],
                cells: [
                  r.room,
                  <>
                    <div className="font-medium text-slate-900">
                      {r.full_name}
                      {r.is_room_head && <Badge tone="purple" className="ml-1.5 align-middle">{t("Room head")}</Badge>}
                    </div>
                    {r.phone && <div className="text-xs tabular-nums text-slate-500">{r.phone}</div>}
                    {r.note && <div className="text-xs text-slate-500">{r.note}</div>}
                  </>,
                  <>
                    <div>{r.major ?? "—"}</div>
                    <div className="text-xs text-slate-500">{[r.degree, r.grade].filter(Boolean).join(" · ")}</div>
                  </>,
                  r.institution ?? "—",
                  t.date(formatDate(r.created_at)),
                  r.is_active ? (
                    <div key="m">
                      <div className="flex justify-end gap-1">
                        {st && <Badge tone={st.tone}>{t(st.label)}</Badge>}
                      </div>
                      <div className="mt-0.5 font-medium text-emerald-700 dark:text-emerald-400">{formatUsd(r.paid)}</div>
                      {r.remaining > 0 && <div className="text-xs font-medium text-red-600">{t("{amount} due", { amount: formatUsd(r.remaining) })}</div>}
                      {r.submittedAt && (
                        <div className="text-xs text-slate-500">
                          {r.submittedAt}
                          {r.sentAsRoom && ` · ${t("sent as room {room}", { room: r.sentAsRoom })}`}
                        </div>
                      )}
                    </div>
                  ) : (
                    <Badge>{t("Moved out")}</Badge>
                  ),
                  <ResidentActions key="a" r={r} formOptions={formOptions} />,
                ],
              };
            })}
          />
          </div>
          </>
        )}
      </Card>
    </>
  );
}

/** Edit / move out / delete buttons, shared by the table and the phone cards. */
export function ResidentActions({ r, formOptions }: { r: DormResident; formOptions: ResidentFormOptions }) {
  const t = useT();
  return (
      <div className="flex justify-end gap-1">
        <ResidentFormButton resident={r} options={formOptions} />
        <ConfirmAction
          action={setResidentActive.bind(null, r.id, !r.is_active)}
          title={t(r.is_active ? "Mark {name} as moved out?" : "Move {name} back in?", { name: r.full_name })}
          description={
            t(
              r.is_active
                ? "They will no longer be counted as unpaid. Past payments are kept."
                : "They will be counted in the monthly paid / unpaid list again.",
            )
          }
          confirmLabel={t(r.is_active ? "Move out" : "Move back in")}
          confirmVariant={r.is_active ? "danger" : "primary"}
          variant="ghost"
          size="icon"
          label={t(r.is_active ? "Move out" : "Move back in")}
        >
          {r.is_active ? <LogOut className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
        </ConfirmAction>
        <ConfirmAction
          action={deleteResident.bind(null, r.id)}
          title={t("Delete {name}?", { name: r.full_name })}
          description={t("They are removed from the residents list. Past payments are kept. This cannot be undone.")}
          confirmLabel={t("Delete")}
          confirmVariant="danger"
          variant="ghost-danger"
          size="icon"
          label={t("Delete")}
        >
          <Trash2 className="h-4 w-4" />
        </ConfirmAction>
      </div>
  );
}

const CARD_TONE: Record<PayState | "moved", string> = {
  paid: "border-t-emerald-500",
  pending: "border-t-amber-400",
  rejected: "border-t-red-500",
  unpaid: "border-t-red-500",
  moved: "border-t-slate-300",
};

/**
 * Phones and small tablets: the residents as cards, PAGE_SIZE at a time with "Show more",
 * so a list of hundreds is not one very long page.
 */
function PhoneResidents({ rows, periodLabel, formOptions }: { rows: ResidentRow[]; periodLabel: string; formOptions: ResidentFormOptions }) {
  const t = useT();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const left = rows.length - limit;
  return (
    <div className="md:hidden">
      <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 sm:gap-3">
        {rows.slice(0, limit).map((r) => (
          <ResidentCard key={r.id} r={r} periodLabel={periodLabel} formOptions={formOptions} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-3 text-xs text-slate-500">
        <span>{t("Showing {from}–{to} of {total}", { from: 1, to: Math.min(limit, rows.length), total: rows.length })}</span>
        {left > 0 && (
          <button
            type="button"
            onClick={() => setLimit((n) => n + PAGE_SIZE)}
            className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-surface px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {t("Show {n} more", { n: Math.min(PAGE_SIZE, left) })}
          </button>
        )}
      </div>
    </div>
  );
}

/** One resident on a phone: payment state on top, like a payment card, then who they are. Compact, so more fit on screen. */
function ResidentCard({ r, periodLabel, formOptions }: { r: ResidentRow; periodLabel: string; formOptions: ResidentFormOptions }) {
  const t = useT();
  const st = r.state ? STATES[r.state] : null;
  const paid = r.state === "paid";
  const waiting = r.state === "pending";
  return (
    <div className={cn("flex flex-col overflow-hidden rounded-xl border border-t-4 border-slate-200 bg-surface shadow-sm", CARD_TONE[r.is_active ? (r.state ?? "unpaid") : "moved"])}>
      <div className="flex items-start justify-between gap-3 px-3 pb-2 pt-2.5">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">
            {r.full_name}
            {r.is_room_head && <Badge tone="purple" className="ml-1.5 align-middle">{t("Room head")}</Badge>}
          </p>
          {/* Room, grade and school on one line; degree / major and phone on the next. */}
          <p className="truncate text-xs text-slate-600">
            {[t("Room {room}", { room: r.room }), r.grade, r.institution].filter(Boolean).join(" · ")}
          </p>
          {(r.major || r.degree || r.phone) && (
            <p className="truncate text-xs text-slate-500">{[r.degree, r.major, r.phone].filter(Boolean).join(" · ")}</p>
          )}
        </div>
        {r.is_active ? (
          <div className="flex shrink-0 flex-col items-end gap-1">
            {st && <Badge tone={st.tone}>{t(st.label)}</Badge>}
          </div>
        ) : (
          <Badge className="shrink-0">{t("Moved out")}</Badge>
        )}
      </div>

      {r.is_active && (
        <div className={cn("mx-3 flex items-center justify-between gap-3 rounded-lg px-3 py-1.5", paid ? "bg-emerald-50 text-emerald-800 dark:text-emerald-300" : waiting ? "bg-amber-50 text-amber-800 dark:text-amber-300" : "bg-red-50 text-red-700 dark:text-red-400")}>
          <div className="flex min-w-0 items-center gap-2">
            {paid ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : waiting ? <Clock className="h-5 w-5 shrink-0" /> : <UserX className="h-5 w-5 shrink-0" />}
            <div className="min-w-0">
              <p className="truncate text-xs font-medium">{periodLabel}</p>
              {r.submittedAt && <p className="truncate text-[11px] opacity-80">{r.submittedAt}{r.sentAsRoom && ` · ${t("sent as room {room}", { room: r.sentAsRoom })}`}</p>}
            </div>
          </div>
          <div className="shrink-0 text-right tabular-nums">
            <p className="text-base font-bold leading-tight">{formatUsd(r.paid)}</p>
            {r.remaining > 0 && <p className="text-xs font-medium">{t("{amount} due", { amount: formatUsd(r.remaining) })}</p>}
          </div>
        </div>
      )}

      {r.note && <p className="mx-3 mt-1.5 text-xs text-slate-500">{r.note}</p>}

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-1">
        <span className="text-[11px] text-slate-400">{t.date(formatDate(r.created_at))}</span>
        <ResidentActions r={r} formOptions={formOptions} />
      </div>
    </div>
  );
}
