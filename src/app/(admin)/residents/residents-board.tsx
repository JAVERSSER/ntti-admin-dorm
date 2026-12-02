"use client";

import { useMemo, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, Coins, LogIn, LogOut, Trash2, UserX, Users } from "lucide-react";
import { formatDate, formatNumber } from "@/lib/format";
import { nameKey, type PayState } from "@/lib/match";
import { formatUsd } from "@/lib/money";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { StatCard } from "@/components/ui/stat-card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/components/ui/cn";
import { SortableTable } from "@/components/ui/sortable-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { ResidentFormButton, type ResidentFormOptions } from "./resident-form";
import { deleteResident, setResidentActive } from "./actions";
import type { DormResident } from "@/lib/types";
import { useT } from "@/i18n/client";

const STATES: Record<PayState, { label: string; tone: "green" | "yellow" | "red" | "gray" }> = {
  paid: { label: "Paid", tone: "green" },
  pending: { label: "Waiting review", tone: "yellow" },
  rejected: { label: "Rejected", tone: "red" },
  unpaid: { label: "Not paid", tone: "gray" },
};

/**
 * Payment filter values, also used by the stat cards: "notpaid" = no payment sent,
 * "rejected" = sent but rejected.
 */
const PAY_FILTERS = [
  { value: "paid", label: "Paid" },
  { value: "pending", label: "Pending" },
  { value: "notpaid", label: "Not paid" },
  { value: "rejected", label: "Rejected" },
  // Not a tab: Not paid + Rejected together, used by the Overview page's "Not paid" links.
  { value: "owing", label: "Not paid" },
] as const;
type PayFilter = (typeof PAY_FILTERS)[number]["value"] | "";

/** Case-insensitive match, like the counts on the Schools / Degrees / Majors / Grades pages. */
function same(value: string | null, filter: string): boolean {
  return (value ?? "").trim().toLowerCase() === filter.trim().toLowerCase();
}

/** The dropdown filters, in order, and the resident field each one reads. */
const FACETS = ["room", "school", "degree", "major", "grade"] as const;
type Facet = (typeof FACETS)[number];
const FACET_VALUE: Record<Facet, (r: ResidentRow) => string | null> = {
  room: (r) => r.room,
  school: (r) => r.institution,
  degree: (r) => r.degree,
  major: (r) => r.major,
  grade: (r) => r.grade,
};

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
  fee,
  rooms,
  schools,
  grades,
  degrees,
  majors,
  formOptions,
  monthSelect,
  notice,
}: {
  rows: ResidentRow[];
  periodLabel: string;
  /** Monthly fee from Settings; null when not set. */
  fee: number | null;
  rooms: string[];
  schools: string[];
  grades: string[];
  degrees: string[];
  majors: string[];
  formOptions: ResidentFormOptions;
  monthSelect: ReactNode;
  /** Shown between the cards and the table. */
  notice?: ReactNode;
}) {
  const t = useT();
  const params = useSearchParams();
  const pathname = usePathname();
  const payParam = params.get("pay") ?? "";
  const pay: PayFilter = PAY_FILTERS.some((f) => f.value === payParam) ? (payParam as PayFilter) : "";
  const room = params.get("room") ?? "";
  const school = params.get("school") ?? "";
  const grade = params.get("grade") ?? "";
  const degree = params.get("degree") ?? "";
  const major = params.get("major") ?? "";
  const showMoved = params.get("show") === "moved";
  const qRaw = (params.get("q") ?? "").trim();
  const q = nameKey(qRaw);

  const active = useMemo(() => rows.filter((r) => r.is_active), [rows]);
  const moved = useMemo(() => rows.filter((r) => !r.is_active), [rows]);
  const counts = useMemo(() => {
    const c: Record<PayState, number> = { paid: 0, pending: 0, rejected: 0, unpaid: 0 };
    for (const r of active) if (r.state) c[r.state] += 1;
    return c;
  }, [active]);
  const money = useMemo(() => {
    let paid = 0;
    let remaining = 0;
    for (const r of active) {
      paid += r.paid;
      remaining += r.remaining;
    }
    return { due: fee ? fee * active.length : 0, paid, remaining };
  }, [active, fee]);

  // Rows in the current tab that match the search box (name, or room number).
  const base = useMemo(() => {
    const roomQ = qRaw.toLowerCase();
    return (showMoved ? moved : active).filter((r) => {
      if (q && !nameKey(r.full_name).includes(q) && !r.room.toLowerCase().includes(roomQ)) return false;
      if (pay && !showMoved && !payMatches(r, pay)) return false;
      return true;
    });
  }, [active, moved, showMoved, q, qRaw, pay]);

  const selected: Record<Facet, string> = { room, school, degree, major, grade };

  /** Does the row pass every dropdown, except the one named in `skip`? */
  const passes = (r: ResidentRow, skip?: Facet) =>
    FACETS.every((f) => f === skip || !selected[f] || (f === "room" ? r.room === selected[f] : same(FACET_VALUE[f](r), selected[f])));

  const visible = base.filter((r) => passes(r));

  /**
   * Each dropdown lists only the values that still give results with the other
   * filters applied (so picking a school narrows the majors), with how many residents.
   */
  const facetOptions = (f: Facet, values: string[]) => {
    const n = new Map<string, number>();
    for (const r of base) {
      if (!passes(r, f)) continue;
      const v = (FACET_VALUE[f](r) ?? "").trim();
      if (!v) continue;
      const k = f === "room" ? v : v.toLowerCase();
      n.set(k, (n.get(k) ?? 0) + 1);
    }
    return values
      .map((v) => ({ v, c: n.get(f === "room" ? v : v.trim().toLowerCase()) ?? 0 }))
      .filter(({ v, c }) => c > 0 || (selected[f] && (f === "room" ? v === selected[f] : same(v, selected[f]))))
      .map(({ v, c }) => ({ value: v, label: `${v} (${formatNumber(c)})` }));
  };

  // Update the address bar without asking the server for a new page.
  function chooseView(next: PayFilter | "moved") {
    const sp = new URLSearchParams(params.toString());
    sp.delete("pay");
    sp.delete("show");
    if (next === "moved") sp.set("show", "moved");
    else if (next) sp.set("pay", next);
    window.history.pushState(null, "", sp.size ? `${pathname}?${sp}` : pathname);
  }
  const choosePay = (next: PayFilter) => chooseView(next);

  const view: PayFilter | "moved" = showMoved ? "moved" : pay;
  const tabs: { value: PayFilter | "moved"; label: string; count: number }[] = [
    { value: "", label: t("All"), count: active.length },
    { value: "paid", label: t("Paid"), count: counts.paid },
    { value: "pending", label: t("Pending"), count: counts.pending },
    { value: "notpaid", label: t("Not paid"), count: counts.unpaid },
    { value: "rejected", label: t("Rejected"), count: counts.rejected },
    { value: "moved", label: t("Moved out"), count: moved.length },
  ];

  const onList = !showMoved;
  return (
    <>
      <div className={"mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
        <StatCard label={t("Residents")} value={formatNumber(active.length)} icon={<Users className="h-5 w-5" />} accent="blue" hint={periodLabel} onClick={() => choosePay("")} selected={onList && !pay} />
        <StatCard label={t("Paid")} value={formatNumber(counts.paid)} icon={<CheckCircle2 className="h-5 w-5" />} accent="green" hint={t("{amount} collected", { amount: formatUsd(money.paid) })} onClick={() => choosePay("paid")} selected={onList && pay === "paid"} />
        <StatCard
          label={t("Not paid")}
          value={formatNumber(counts.unpaid)}
          icon={<UserX className="h-5 w-5" />}
          accent="amber"
          hint={counts.rejected ? t("+ {n} rejected, must pay again", { n: counts.rejected }) : t("No payment sent yet")}
          onClick={() => choosePay("notpaid")}
          selected={onList && pay === "notpaid"}
        />
        <StatCard
          label={t("Total due")}
          value={fee ? formatUsd(money.due) : "—"}
          icon={<Coins className="h-5 w-5" />}
          accent="slate"
          hint={fee ? `${formatNumber(active.length)} × ${formatUsd(fee)} · ${t("{amount} remaining", { amount: formatUsd(money.remaining) })}` : t("Set the monthly fee in Settings")}
        />
      </div>

      {notice}

      <Card>
        {/* Payment state and moved-out list as tabs: every choice visible, one click. */}
        <div role="tablist" aria-label={t("Payment")} className="flex gap-1 overflow-x-auto border-b border-slate-100 px-4 pt-3">
          {tabs.map((tab) => {
            const on = view === tab.value || (view === "owing" && (tab.value === "notpaid" || tab.value === "rejected"));
            return (
              <button
                key={tab.value || "all"}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => chooseView(tab.value)}
                className={cn(
                  "-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition",
                  on ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800",
                )}
              >
                {tab.label}
                <span className={cn("rounded-full px-1.5 text-xs tabular-nums", on ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-500")}>
                  {formatNumber(tab.count)}
                </span>
              </button>
            );
          })}
        </div>
        <FilterBar
          local
          searchPlaceholder={t("Search name or room…")}
          filters={[
            { name: "room", label: t("Room"), options: facetOptions("room", rooms) },
            { name: "school", label: t("School"), options: facetOptions("school", schools) },
          ]}
          moreFilters={[
            { name: "degree", label: t("Degree"), options: facetOptions("degree", degrees) },
            { name: "major", label: t("Major"), options: facetOptions("major", majors) },
            { name: "grade", label: t("Grade"), options: facetOptions("grade", grades) },
          ]}
        >
          {monthSelect}
        </FilterBar>

        {visible.length === 0 ? (
          <EmptyState title={t("No residents found")} description={t("Try another filter, or add residents.")} />
        ) : (
          <>
          {/* Phones: one card per resident, like the payment cards. */}
          <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 md:hidden">
            {visible.map((r) => (
              <ResidentCard key={r.id} r={r} periodLabel={periodLabel} formOptions={formOptions} />
            ))}
          </div>
          <div className="hidden md:block">
          <SortableTable
            columns={[
              { label: t("Room"), sortable: true, width: "5.5rem", cellClassName: "font-semibold text-slate-900" },
              { label: t("Name"), sortable: true },
              { label: t("Degree / Major / Grade"), sortable: true },
              { label: t("School"), sortable: true, width: "7rem" },
              { label: t("Created date"), sortable: true, width: "8.5rem" },
              { label: `${periodLabel} · ${t("Paid / Remaining")}`, sortable: true, width: "10rem", className: "text-right", cellClassName: "text-right tabular-nums" },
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
                    <div className="font-medium text-slate-900">{r.full_name}</div>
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
                : "They will be counted in the monthly paid / not paid list again.",
            )
          }
          confirmLabel={t(r.is_active ? "Moved out" : "Move back in")}
          confirmVariant={r.is_active ? "danger" : "primary"}
          variant="ghost"
          size="icon"
          label={t(r.is_active ? "Moved out" : "Move in")}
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

/** One resident on a phone: payment state on top, like a payment card, then who they are. */
function ResidentCard({ r, periodLabel, formOptions }: { r: ResidentRow; periodLabel: string; formOptions: ResidentFormOptions }) {
  const t = useT();
  const st = r.state ? STATES[r.state] : null;
  const paid = r.state === "paid";
  const waiting = r.state === "pending";
  return (
    <div className={cn("flex flex-col overflow-hidden rounded-xl border border-t-4 border-slate-200 bg-surface shadow-sm", CARD_TONE[r.is_active ? (r.state ?? "unpaid") : "moved"])}>
      <div className="flex items-start justify-between gap-3 p-4 pb-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{r.full_name}</p>
          <p className="truncate text-xs text-slate-600">
            {t("Room {room}", { room: r.room })}
            {r.grade && ` · ${r.grade}`}
          </p>
          {r.phone && <p className="truncate text-xs tabular-nums text-slate-500">{r.phone}</p>}
          {r.institution && <p className="truncate text-xs text-slate-500">{r.institution}</p>}
          {(r.major || r.degree) && <p className="truncate text-xs text-slate-500">{[r.degree, r.major].filter(Boolean).join(" · ")}</p>}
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
        <div className={cn("mx-4 flex items-center justify-between gap-3 rounded-lg px-3 py-2.5", paid ? "bg-emerald-50 text-emerald-800 dark:text-emerald-300" : waiting ? "bg-amber-50 text-amber-800 dark:text-amber-300" : "bg-red-50 text-red-700 dark:text-red-400")}>
          <div className="flex min-w-0 items-center gap-2">
            {paid ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : waiting ? <Clock className="h-5 w-5 shrink-0" /> : <UserX className="h-5 w-5 shrink-0" />}
            <div className="min-w-0">
              <p className="truncate text-xs font-medium">{periodLabel}</p>
              {r.submittedAt && <p className="truncate text-[11px] opacity-80">{r.submittedAt}{r.sentAsRoom && ` · ${t("sent as room {room}", { room: r.sentAsRoom })}`}</p>}
            </div>
          </div>
          <div className="shrink-0 text-right tabular-nums">
            <p className="text-lg font-bold leading-tight">{formatUsd(r.paid)}</p>
            {r.remaining > 0 && <p className="text-xs font-medium">{t("{amount} due", { amount: formatUsd(r.remaining) })}</p>}
          </div>
        </div>
      )}

      {r.note && <p className="mx-4 mt-2 text-xs text-slate-500">{r.note}</p>}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-2">
        <span className="text-[11px] text-slate-400">{t.date(formatDate(r.created_at))}</span>
        <ResidentActions r={r} formOptions={formOptions} />
      </div>
    </div>
  );
}
