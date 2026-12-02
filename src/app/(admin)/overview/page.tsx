import Link from "next/link";
import type { ReactNode } from "react";
import { CheckCircle2, ChevronRight, Clock, UserX } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatNumber, monthRange } from "@/lib/format";
import { fetchAll } from "@/lib/fetch-all";
import { getFirstPaymentMonth, getPayMonth, isPickableMonth, payPageMonths, pickableMonths } from "@/lib/pay-month";
import { MonthSelect } from "../payments/month-select";
import { matchPayments, type PayState, type SubmissionLite } from "@/lib/match";
import { formatUsd, monthlyFee, paidAmount } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { RefreshButton } from "@/components/ui/refresh-button";
import { ExportUnpaidButton, ExportUnpaidExcelButton } from "../residents/export-pdf-button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorNotice } from "@/components/ui/empty-state";
import { cn } from "@/components/ui/cn";
import type { DormResident } from "@/lib/types";
import { getT } from "@/i18n/server";

type Resident = Pick<DormResident, "id" | "room" | "full_name">;
type Sub = SubmissionLite & { for_month: string };

/** People counts and money for one month, counted per resident (not per screenshot). */
type MonthStats = {
  paid: number;
  /** People whose best payment is waiting review (for the bar, which counts people). */
  pending: number;
  /** Every payment of the month waiting review, as on the Payments page (also ones that matched no resident). */
  toReview: number;
  /** Payments of the month that matched no active resident (name or room typed differently). */
  unmatched: number;
  /** No payment, or only a rejected one. */
  unpaid: number;
  /** Every approved payment of the month, as on the Payments and Expenses pages. */
  collected: number;
  /** Fee minus what came in, for everyone not fully paid (waiting review included). */
  owed: number;
  /** Per resident: their state and what they still owe. */
  people: Map<string, { state: PayState; owed: number }>;
};

type RoomStats = { room: string; total: number; paid: number; pending: number; unpaid: number; owed: number; unpaidNames: string[] };

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

function monthStats(residents: Resident[], subs: Sub[], month: string, fee: number | null): MonthStats {
  const monthSubs = subs.filter((s) => s.for_month.startsWith(month));
  const { result, unmatched } = matchPayments(residents, monthSubs);
  const s: MonthStats = {
    paid: 0,
    pending: 0,
    toReview: monthSubs.filter((p) => p.status === "pending").length,
    unmatched: unmatched.length,
    unpaid: 0,
    // All approved money, not only payments matched to a resident, so it agrees with Payments and Expenses.
    collected: monthSubs.reduce((sum, p) => sum + paidAmount(p, fee), 0),
    owed: 0,
    people: new Map(),
  };
  for (const r of residents) {
    const m = result.get(r.id);
    const state = m?.state ?? "unpaid";
    const paid = paidAmount(m?.submission, fee);
    const owed = fee ? Math.max(0, fee - paid) : 0;
    s.people.set(r.id, { state, owed });
    s.owed += owed;
    if (state === "paid") s.paid++;
    else if (state === "pending") s.pending++;
    else s.unpaid++;
  }
  return s;
}

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

export default async function OverviewPage({ searchParams }: PageProps<"/overview">) {
  const sp = await searchParams;
  // Every month back to the oldest payment, newest first.
  // "This month" from the payment schedule (during a month's extra days, still that month), and the month after it.
  const [payMonth, firstMonth] = await Promise.all([getPayMonth(), getFirstPaymentMonth()]);
  const months = payPageMonths(payMonth, firstMonth);
  const month = isPickableMonth(one(sp.month), payMonth) ? one(sp.month) : payMonth;

  const supabase = await createClient();
  const t = await getT();

  const [residentsRes, subsRes, fee] = await Promise.all([
    supabase.from("dorm_residents").select("id, room, full_name").eq("is_active", true).order("room").order("full_name").limit(2000),
    // Every offered month and the chosen one, in pages of 1000 (Supabase returns at most 1000 rows per request).
    fetchAll<Sub>((from, to) =>
      supabase
        .from("payment_submissions")
        .select("id, room, student_name, status, created_at, amount, for_month")
        .gte("for_month", `${[months.at(-1)!.value, month].sort()[0]}-01`)
        .order("id")
        .range(from, to),
    ),
    monthlyFee(supabase),
  ]);

  const residents = (residentsRes.data ?? []) as Resident[];
  const subs = (subsRes.data ?? []) as Sub[];
  const total = residents.length;

  // Every offered month, for the comparison list; the chosen one drives the rest of the page.
  const perMonth = months.map((m) => ({ ...m, stats: monthStats(residents, subs, m.value, fee) }));
  // The chosen month may be one without payments (not in the comparison list).
  const s = perMonth.find((m) => m.value === month)?.stats ?? monthStats(residents, subs, month, fee);
  const monthLabel = t.date(monthRange(month)!.label);

  // Per room, rooms with the most people not paid first, then the most waiting review.
  const byRoom = new Map<string, RoomStats>();
  for (const r of residents) {
    const room = byRoom.get(r.room) ?? byRoom.set(r.room, { room: r.room, total: 0, paid: 0, pending: 0, unpaid: 0, owed: 0, unpaidNames: [] }).get(r.room)!;
    const { state, owed } = s.people.get(r.id) ?? { state: "unpaid" as PayState, owed: 0 };
    room.total++;
    room.owed += owed;
    if (state === "paid") room.paid++;
    else if (state === "pending") room.pending++;
    else {
      room.unpaid++;
      room.unpaidNames.push(r.full_name);
    }
  }
  const rooms = [...byRoom.values()].sort(
    (a, b) => b.unpaid - a.unpaid || b.pending - a.pending || a.room.localeCompare(b.room, undefined, { numeric: true }),
  );
  const roomsDone = rooms.filter((r) => r.paid === r.total).length;

  const residentsLink = (extra: string) => `/residents?month=${month}${extra}`;
  const error = residentsRes.error ?? subsRes.error;

  return (
    <>
      <PageHeader title={t("Overview")} description={t("Who has paid for {period}, by room.", { period: monthLabel })} actions={
          <div className="flex flex-wrap justify-end gap-2">
            <ExportUnpaidButton month={month} />
            <ExportUnpaidExcelButton month={month} />
            <RefreshButton />
          </div>
        }
      />
      {error && <ErrorNotice message={error.message} />}

      {/* Month picker, the same as on Payments: any kept month, up to the month after the payment month. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="w-56">
          <MonthSelect value={month} options={months} withAll={false} {...pickableMonths(payMonth)} />
        </div>
        {month === payMonth && <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-400">{t("This month")}</span>}
      </div>

      {total === 0 ? (
        <Card>
          <EmptyState title={t("No residents yet")} description={t("Add residents on the Residents page to see who has paid.")} />
        </Card>
      ) : (
        <>
          {/* The big picture: one bar, three numbers that always add up to everyone. */}
          <Card className="mb-4 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-lg font-semibold text-slate-900">
                {t("{paid} of {total} people paid", { paid: formatNumber(s.paid), total: formatNumber(total) })}
              </p>
              <p className="text-2xl font-bold tabular-nums text-slate-900">{pct(s.paid, total)}%</p>
            </div>
            <div className="mt-3 flex h-4 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label={t("{paid} of {total} people paid", { paid: s.paid, total })}>
              <div className="bg-blue-600" style={{ width: `${(s.paid / total) * 100}%` }} />
              <div className="bg-amber-400" style={{ width: `${(s.pending / total) * 100}%` }} />
              <div className="bg-rose-400" style={{ width: `${(s.unpaid / total) * 100}%` }} />
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <PeopleBox
                href={residentsLink("&pay=paid")}
                tone="blue"
                icon={<CheckCircle2 className="h-5 w-5" />}
                label={t("Paid")}
                count={s.paid}
                hint={t("{amount} collected", { amount: formatUsd(s.collected) })}
              />
              <PeopleBox
                href={`/payments?status=pending&month=${month}`}
                tone="amber"
                icon={<Clock className="h-5 w-5" />}
                label={t("Waiting review")}
                count={s.toReview}
                hint={s.toReview ? t("Approve or reject these") : t("Nothing to review")}
              />
              <PeopleBox
                href={residentsLink("&pay=owing")}
                tone="rose"
                icon={<UserX className="h-5 w-5" />}
                label={t("Not paid")}
                count={s.unpaid}
                hint={fee ? t("{amount} still owed", { amount: formatUsd(s.owed) }) : t("Set the monthly fee in Settings")}
              />
            </div>

            {s.unmatched > 0 && (
              <Link
                href={residentsLink("")}
                className="mt-3 flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-400"
              >
                {t(s.unmatched > 1 ? "{n} payments this month did not match any resident" : "{n} payment this month did not match any resident", { n: s.unmatched })}
                <ChevronRight className="h-4 w-4" />
              </Link>
            )}

          </Card>

          {/* Rooms: problems first. */}
          <Card className="mb-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-900">{t("Rooms")}</h2>
              <p className="text-xs text-slate-500">
                {t("{done} of {total} rooms fully paid", { done: roomsDone, total: rooms.length })}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {rooms.map((r) => (
                <RoomCard key={r.room} r={r} fee={fee} href={residentsLink(`&room=${encodeURIComponent(r.room)}${r.unpaid ? "&pay=owing" : ""}`)} t={t} />
              ))}
            </div>
          </Card>

          {/* Compare every month. */}
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">{t("Last {n} months", { n: perMonth.length })}</h2>
            <ul className="mt-3 space-y-2">
              {perMonth.map((m) => {
                const p = pct(m.stats.paid, total);
                return (
                  <li key={m.value}>
                    <Link href={`/overview?month=${m.value}`} scroll={false} className={cn("flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50", m.value === month && "bg-slate-50")}>
                      <span className={cn("w-24 shrink-0", m.value === month ? "font-semibold text-slate-900" : "text-slate-600")}>{t.date(m.label)}</span>
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <span className="block h-full rounded-full bg-blue-600" style={{ width: `${p}%` }} />
                      </span>
                      <span className="w-12 shrink-0 text-right font-semibold tabular-nums text-slate-900">{p}%</span>
                      <span className="hidden w-40 shrink-0 text-right text-xs text-slate-500 sm:block">
                        {t("{paid}/{total} paid · {amount}", { paid: m.stats.paid, total, amount: formatUsd(m.stats.collected) })}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}

/** Icon chip colours, as on the StatCard used by the other pages. */
const TONES = {
  blue: "bg-blue-50 text-blue-600 dark:text-blue-400",
  amber: "bg-amber-50 text-amber-600 dark:text-amber-400",
  rose: "bg-rose-50 text-rose-600 dark:text-rose-400",
};

function PeopleBox({ href, tone, icon, label, count, hint }: { href: string; tone: keyof typeof TONES; icon: ReactNode; label: string; count: number; hint: string }) {
  return (
    <Link href={href} className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-surface p-4 shadow-sm transition hover:border-blue-300 hover:shadow-md">
      <div className={cn("shrink-0 rounded-lg p-2", TONES[tone])}>{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="text-2xl font-semibold tabular-nums leading-tight text-slate-900">{formatNumber(count)}</p>
        <p className="truncate text-xs text-slate-500">{hint}</p>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600" />
    </Link>
  );
}

const ROOM_TONE = {
  unpaid: "border-t-rose-500",
  pending: "border-t-amber-400",
  done: "border-t-blue-600",
};

function RoomCard({ r, fee, href, t }: { r: RoomStats; fee: number | null; href: string; t: Awaited<ReturnType<typeof getT>> }) {
  const tone = r.unpaid ? "unpaid" : r.pending ? "pending" : "done";
  const shownNames = r.unpaidNames.slice(0, 3);
  return (
    <Link href={href} className={cn("flex flex-col rounded-xl border border-t-4 border-slate-200 bg-surface p-4 shadow-sm transition hover:shadow-md", ROOM_TONE[tone])}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-base font-semibold text-slate-900">{r.room}</p>
        <p className="text-sm font-semibold tabular-nums text-slate-700">
          {r.paid}/{r.total} <span className="text-xs font-normal text-slate-500">{t("paid")}</span>
        </p>
      </div>
      <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className="bg-blue-600" style={{ width: `${(r.paid / r.total) * 100}%` }} />
        <div className="bg-amber-400" style={{ width: `${(r.pending / r.total) * 100}%` }} />
        <div className="bg-rose-400" style={{ width: `${(r.unpaid / r.total) * 100}%` }} />
      </div>
      {tone === "done" ? (
        <p className="mt-3 text-xs font-medium text-blue-700 dark:text-blue-400">{t("Everyone has paid")}</p>
      ) : (
        <div className="mt-3 space-y-1 text-xs">
          {fee && r.owed > 0 ? <p className="font-semibold text-rose-700 dark:text-rose-400">{t("{amount} still owed", { amount: formatUsd(r.owed) })}</p> : null}
          {shownNames.length > 0 && (
            <p className="text-slate-600">
              {t("Not paid")}: {shownNames.join(", ")}
              {r.unpaidNames.length > shownNames.length && ` ${t("+{n} more", { n: r.unpaidNames.length - shownNames.length })}`}
            </p>
          )}
          {r.pending > 0 && <p className="text-amber-700 dark:text-amber-300">{t("{n} waiting review", { n: r.pending })}</p>}
        </div>
      )}
    </Link>
  );
}
