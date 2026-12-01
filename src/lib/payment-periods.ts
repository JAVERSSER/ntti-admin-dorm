// Payment schedule (Settings → Payment schedule): a default schedule every month
// follows (app_settings.payment_default, e.g. "opens on the 25th of the month
// before, closes on the 10th"), and optional dates for this month or next month
// (app_settings.payment_periods) that replace the default for that month. Keep the rules in step with the user
// app's src/lib/options.ts, which applies them on the payment form.

import { MONTHS } from "./format";

/** A month's window: residents can pay for `month` from `opens` to `closes` (YYYY-MM-DD, inclusive). */
export type PaymentPeriod = { month: string; opens: string; closes: string; note?: string | null };

export const NOTE_MAX = 300;

/** Shown to residents when a month's payment time has ended, until an admin sets other text. Keep in step with the user app. */
export const DEFAULT_CLOSED_MESSAGE = "សូមទាក់ទងមកលោក គ្រូ 069297337";

const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function isMonth(v: string): boolean {
  return YM.test(v);
}

/** A real calendar date written YYYY-MM-DD. */
export function isDate(v: string): boolean {
  return YMD.test(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
}

/** Keep only well-formed entries from app_settings.payment_periods. */
export function parsePeriods(raw: unknown): PaymentPeriod[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((p) => {
    const { month, opens, closes, note } = (p ?? {}) as Record<string, unknown>;
    return typeof month === "string" && isMonth(month) && typeof opens === "string" && isDate(opens) && typeof closes === "string" && isDate(closes) && opens <= closes
      ? [{ month, opens, closes, note: typeof note === "string" && note.trim() ? note.trim().slice(0, NOTE_MAX) : null }]
      : [];
  });
}

/** YYYY-MM moved by `ahead` months. */
export function shiftMonth(ym: string, ahead: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + ahead, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthName(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/**
 * The default schedule for a month nobody scheduled one by one (Settings → Payment
 * schedule → Default). Example: opens on the 25th of the month before, closes on
 * the 10th of the month. A day past the end of a short month means its last day.
 */
export type PaymentDefault = {
  opensDay: number;
  opensIn: "previous" | "same";
  closesDay: number;
  closesIn: "same" | "next";
  note: string | null;
};

/**
 * Used until an admin sets a default: each month opens on the 3rd and closes on the
 * 2nd of the next month (November is 3 Nov – 2 Dec; the 3rd starts the new payment
 * month). No gap and no overlap between months. Keep the admin and user apps in step.
 */
export const BUILT_IN_DEFAULT: PaymentDefault = { opensDay: 3, opensIn: "same", closesDay: 2, closesIn: "next", note: null };

const dayOk = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 31;

/** app_settings.payment_default, or the built-in default when it is missing or broken. */
export function parseDefault(raw: unknown): PaymentDefault {
  const d = (raw ?? {}) as Record<string, unknown>;
  if (!dayOk(d.opensDay) || !dayOk(d.closesDay) || (d.opensIn !== "previous" && d.opensIn !== "same") || (d.closesIn !== "same" && d.closesIn !== "next")) {
    return BUILT_IN_DEFAULT;
  }
  const note = typeof d.note === "string" && d.note.trim() ? d.note.trim().slice(0, 300) : null;
  return { opensDay: d.opensDay, opensIn: d.opensIn, closesDay: d.closesDay, closesIn: d.closesIn, note };
}

/** Day `day` of YYYY-MM as YYYY-MM-DD, or the month's last day if it is shorter. */
function dayIn(ym: string, day: number): string {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ym}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/** The window the default gives month `ym`. */
export function defaultPeriod(ym: string, def: PaymentDefault = BUILT_IN_DEFAULT): PaymentPeriod {
  return {
    month: ym,
    opens: dayIn(def.opensIn === "previous" ? shiftMonth(ym, -1) : ym, def.opensDay),
    closes: dayIn(def.closesIn === "next" ? shiftMonth(ym, 1) : ym, def.closesDay),
    note: def.note,
  };
}

/** Last day of YYYY-MM as YYYY-MM-DD. */
export function lastDayOf(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** The window that applies to `ym`: its own dates if set, else the default schedule. */
export function periodFor(ym: string, periods: PaymentPeriod[], def: PaymentDefault = BUILT_IN_DEFAULT): PaymentPeriod & { custom: boolean } {
  const p = periods.find((x) => x.month === ym);
  return p ? { ...p, custom: true } : { ...defaultPeriod(ym, def), custom: false };
}

/**
 * The payment month residents are in on `today`, which follows the schedule, not the
 * calendar: with "3rd → 3rd of the next month", 1 December is still in November.
 * It is the earliest month whose window is open today; if none is open, the latest
 * month whose window has started; otherwise the calendar month.
 */
export function currentPayMonth(today: string, periods: PaymentPeriod[], def: PaymentDefault = BUILT_IN_DEFAULT): string {
  const cal = today.slice(0, 7);
  const windows = [-1, 0, 1].map((ahead) => periodFor(shiftMonth(cal, ahead), periods, def));
  const open = windows.find((p) => p.opens <= today && today <= p.closes);
  if (open) return open.month;
  const started = windows.filter((p) => p.opens <= today).pop();
  return started?.month ?? cal;
}

/** Months residents can pay for on `today` (YYYY-MM-DD): this payment month and/or the next. */
export function openMonths(today: string, periods: PaymentPeriod[], def: PaymentDefault = BUILT_IN_DEFAULT): string[] {
  const current = currentPayMonth(today, periods, def);
  return [0, 1]
    .map((ahead) => periodFor(shiftMonth(current, ahead), periods, def))
    .filter((p) => p.opens <= today && today <= p.closes)
    .map((p) => p.month);
}

/** YYYY-MM-DD moved by `n` days. */
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * The months a payment window may count for, given its open and close dates: the open
 * date's month, or the month after it (e.g. 25 Nov → 5 Dec can pay for November or
 * December). The window must close in the paid month or the month after it, so the
 * month after is offered only when the window closes in that month or later.
 */
export function payForChoices(opens: string, closes: string | null): string[] {
  const first = opens.slice(0, 7);
  const second = shiftMonth(first, 1);
  return !closes || closes.slice(0, 7) >= second ? [first, second] : [first];
}

/** The windows of `count` months starting at `from` (YYYY-MM), each its own dates or the default. */
export function upcomingWindows(from: string, count: number, periods: PaymentPeriod[], def: PaymentDefault = BUILT_IN_DEFAULT) {
  return Array.from({ length: count }, (_, i) => periodFor(shiftMonth(from, i), periods, def));
}

/**
 * Problems between one month's window and the next one:
 * - gap: days on which neither month can be paid (from–to, inclusive);
 * - order: a month opens before the month before it, which confuses residents.
 * Overlaps are normal (residents can pay this month and next month on the same day).
 */
export type ScheduleWarning =
  | { kind: "gap"; before: string; after: string; from: string; to: string }
  | { kind: "order"; before: string; after: string };

export function scheduleWarnings(windows: PaymentPeriod[]): ScheduleWarning[] {
  const out: ScheduleWarning[] = [];
  for (let i = 1; i < windows.length; i++) {
    const a = windows[i - 1];
    const b = windows[i];
    if (b.opens < a.opens) out.push({ kind: "order", before: a.month, after: b.month });
    else if (b.opens > addDays(a.closes, 1)) out.push({ kind: "gap", before: a.month, after: b.month, from: addDays(a.closes, 1), to: addDays(b.opens, -1) });
  }
  return out;
}

/** How many months Settings → Payment schedule lists (Coming months, and the default schedule's month choices). */
export const COMING_MONTHS = 6;

/** The most months Coming months can list after "Add month" (dates can be saved up to 24 months ahead). */
export const MAX_COMING_MONTHS = 24;

/** The months listed under Coming months: the payment month residents are in now and the ones after it. */
export function comingMonths(payMonth: string): string[] {
  return Array.from({ length: COMING_MONTHS }, (_, i) => shiftMonth(payMonth, i));
}
