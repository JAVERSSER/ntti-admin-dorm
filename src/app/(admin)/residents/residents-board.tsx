"use client";

import { useMemo, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CheckCircle2, Coins, LogIn, LogOut, Trash2, UserX, Users } from "lucide-react";
import { formatDate, formatNumber } from "@/lib/format";
import { nameKey, type PayState } from "@/lib/match";
import { formatUsd } from "@/lib/money";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { StatCard } from "@/components/ui/stat-card";
import { Badge } from "@/components/ui/badge";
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

/** Payment filter values, also used by the stat cards: "notpaid" = no payment or rejected. */
const PAY_FILTERS = [
  { value: "paid", label: "Paid" },
  { value: "notpaid", label: "Not paid" },
] as const;
type PayFilter = (typeof PAY_FILTERS)[number]["value"] | "";

/** Case-insensitive match, like the counts on the Schools / Degrees / Majors / Grades pages. */
function same(value: string | null, filter: string): boolean {
  return (value ?? "").trim().toLowerCase() === filter.trim().toLowerCase();
}

function payMatches(state: PayState | null, pay: PayFilter): boolean {
  return pay === "notpaid" ? state === "unpaid" || state === "rejected" : state === pay;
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
  const q = nameKey(params.get("q") ?? "");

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

  const visible = useMemo(
    () =>
      (showMoved ? moved : active).filter((r) => {
        if (room && r.room !== room) return false;
        if (school && !same(r.institution, school)) return false;
        if (grade && !same(r.grade, grade)) return false;
        if (degree && !same(r.degree, degree)) return false;
        if (major && !same(r.major, major)) return false;
        if (q && !nameKey(r.full_name).includes(q)) return false;
        if (pay && !showMoved && !payMatches(r.state, pay)) return false;
        return true;
      }),
    [active, moved, showMoved, room, school, grade, degree, major, q, pay],
  );

  // Update the address bar without asking the server for a new page.
  function choosePay(next: PayFilter) {
    const sp = new URLSearchParams(params.toString());
    if (next) sp.set("pay", next);
    else sp.delete("pay");
    sp.delete("show");
    window.history.pushState(null, "", sp.size ? `${pathname}?${sp}` : pathname);
  }

  const onList = !showMoved;
  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("Residents")} value={formatNumber(active.length)} icon={<Users className="h-5 w-5" />} accent="blue" hint={periodLabel} onClick={() => choosePay("")} selected={onList && !pay} />
        <StatCard
          label={t("Total due")}
          value={fee ? formatUsd(money.due) : "—"}
          icon={<Coins className="h-5 w-5" />}
          accent="slate"
          hint={fee ? `${formatNumber(active.length)} × ${formatUsd(fee)}` : t("Set the monthly fee in Settings")}
        />
        <StatCard label={t("Paid")} value={formatNumber(counts.paid)} icon={<CheckCircle2 className="h-5 w-5" />} accent="green" hint={t("{amount} collected", { amount: formatUsd(money.paid) })} onClick={() => choosePay("paid")} selected={onList && pay === "paid"} />
        <StatCard
          label={t("Not paid")}
          value={formatNumber(counts.unpaid + counts.rejected)}
          icon={<UserX className="h-5 w-5" />}
          accent="red"
          hint={[fee ? t("{amount} remaining", { amount: formatUsd(money.remaining) }) : null, counts.rejected ? t("{n} rejected", { n: counts.rejected }) : null].filter(Boolean).join(" · ") || undefined}
          onClick={() => choosePay("notpaid")}
          selected={onList && pay === "notpaid"}
        />
      </div>

      {notice}

      <Card>
        <FilterBar
          local
          searchPlaceholder={t("Search name…")}
          filters={[
            { name: "pay", label: t("Payment"), options: PAY_FILTERS.map((s) => ({ value: s.value, label: t(s.label) })) },
            { name: "room", label: t("Room"), options: rooms.map((r) => ({ value: r, label: r })) },
            { name: "school", label: t("School"), options: schools.map((s) => ({ value: s, label: s })) },
            { name: "degree", label: t("Degree"), options: degrees.map((d) => ({ value: d, label: d })) },
            { name: "major", label: t("Major"), options: majors.map((m) => ({ value: m, label: m })) },
            { name: "grade", label: t("Grade"), options: grades.map((g) => ({ value: g, label: g })) },
            { name: "show", label: t("List"), options: [{ value: "moved", label: t("Moved out") }] },
          ]}
        >
          {monthSelect}
        </FilterBar>

        {visible.length === 0 ? (
          <EmptyState title={t("No residents found")} description={t("Try another filter, or add residents.")} />
        ) : (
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
                      {st && <Badge tone={st.tone}>{t(st.label)}</Badge>}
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
                  <div key="a" className="flex justify-end gap-1">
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
