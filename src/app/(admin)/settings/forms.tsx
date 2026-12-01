"use client";

import { useState } from "react";
import { AlertTriangle, History, CalendarClock, Plus, ChevronLeft, ChevronRight, FileSpreadsheet, Pencil, RotateCcw, Trash2, UserPlus, Wand2 } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { DatePicker } from "@/components/ui/date-picker";
import { useAction } from "@/components/ui/use-action";
import { clearPaymentPeriod, resetPaymentPeriods, createAdmin, savePaymentClosedMessage, savePaymentDefault, savePaymentPeriod, updateAdmin, updateMonthlyFee } from "./actions";
import { Badge } from "@/components/ui/badge";
import { ConfirmAction } from "@/components/ui/confirm-action";
import {
  COMING_MONTHS,
  MAX_COMING_MONTHS,
  DEFAULT_CLOSED_MESSAGE,
  defaultPeriod,
  lastDayOf,
  comingMonths,
  monthName,
  payForChoices,
  scheduleWarnings,
  shiftMonth,
  upcomingWindows,
  type PaymentDefault,
  type PaymentPeriod,
  type ScheduleWarning,
} from "@/lib/payment-periods";
import { formatDate } from "@/lib/format";
import type { Admin } from "@/lib/types";
import { useT } from "@/i18n/client";

export function MonthlyFeeForm({ fee }: { fee: number | null }) {
  const t = useT();
  const saved = fee == null ? "" : fee.toFixed(2);
  const [value, setValue] = useState(saved);
  const { run, pending, fieldErrors } = useAction(updateMonthlyFee);
  const changed = value.trim() !== "" && Number(value) !== Number(saved);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(new FormData(e.currentTarget));
      }}
    >
      <Field label={t("Monthly fee (USD)")} htmlFor="fee" error={fieldErrors.fee} hint={t("Each resident's QR asks for exactly this amount.")}>
        <div className="flex gap-2">
          <Input id="fee" name="fee" type="number" inputMode="decimal" min="0.01" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} placeholder={t("e.g. 45.00")} required />
          <Button type="submit" loading={pending} disabled={!changed}>{t("Save")}</Button>
        </div>
      </Field>
    </form>
  );
}

/** A random 16-character password that passes the admin password rules. */
function randomPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(16));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/** Password input with a "Generate" button that fills in a strong password. */
function PasswordInput({ id, required }: { id: string; required?: boolean }) {
  const t = useT();
  const [value, setValue] = useState("");
  return (
    <div className="flex gap-2">
      <Input id={id} name="password" type="text" autoComplete="off" required={required} value={value} onChange={(e) => setValue(e.target.value)} className="font-mono" />
      <Button type="button" variant="secondary" onClick={() => setValue(randomPassword())}>
        <Wand2 className="h-4 w-4" /> {t("Generate")}
      </Button>
    </div>
  );
}

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/** Days of YYYY-MM as YYYY-MM-DD, with nulls before the 1st so weeks start on Monday. */
function monthCells(ym: string): (string | null)[] {
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = Sunday
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first + 6) % 7;
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`)];
}

/** One schedule problem in words, e.g. "No month can be paid from 4 Dec to 9 Dec (between November and December)." */
export function useWarningText() {
  const t = useT();
  return (w: ScheduleWarning) =>
    w.kind === "gap"
      ? t("No month can be paid from {from} to {to} (between {before} and {after}).", {
          from: t.date(formatDate(w.from)),
          to: t.date(formatDate(w.to)),
          before: t.date(monthName(w.before)),
          after: t.date(monthName(w.after)),
        })
      : t("{after} opens before {before}. Residents may pay for the wrong month.", { before: t.date(monthName(w.before)), after: t.date(monthName(w.after)) });
}

/** Amber box listing schedule problems; nothing when there are none. */
function WarningList({ warnings, className = "" }: { warnings: ScheduleWarning[]; className?: string }) {
  const t = useT();
  const text = useWarningText();
  if (warnings.length === 0) return null;
  return (
    <div role="status" className={`rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-400 ${className}`}>
      <p className="flex items-center gap-1.5 font-semibold">
        <AlertTriangle className="h-4 w-4" /> {t("Check these dates")}
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {warnings.map((w) => (
          <li key={`${w.kind}-${w.before}`}>{text(w)}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Pop-up calendar showing two months; ‹ › move to any month. The first click picks
 * the open date, the second the close date (on or after it, at most the end of the
 * month after the open date's month). Then the admin says which month these payments
 * are for ("Pays for"): the open date's month, or the month after it when the window
 * closes in it (25 Nov → 5 Dec can be for December). When both are possible the admin
 * must choose; nothing is guessed. A plain-words summary and any gaps it would leave
 * are shown before Confirm, which hands back the month and both dates.
 */
function RangePickerModal({
  open,
  onClose,
  initial,
  startMonth,
  pending,
  onConfirm,
  title,
  description,
  check,
  fixedMonth,
  extra,
}: {
  open: boolean;
  onClose: () => void;
  /** Dates to start from; `month` = the month they pay for, if already known. */
  initial: { month?: string; opens: string; closes: string } | null;
  /** The calendar opens showing this month and the next. */
  startMonth: string;
  pending: boolean;
  onConfirm: (month: string, opens: string, closes: string) => void;
  title: string;
  description: string;
  /** Problems the picked dates would cause (e.g. days no month can be paid), shown before Confirm. */
  check?: (month: string, opens: string, closes: string) => ScheduleWarning[];
  /**
   * The month these dates pay for, when it was chosen first (a month's own dates). Then no
   * "Pays for" choice is shown and only days that fit the month can be picked: it opens in
   * the month before or the month itself, and closes in the month itself or the month after.
   */
  fixedMonth?: string;
  /** Extra fields under the calendar (e.g. a message). */
  extra?: React.ReactNode;
}) {
  const t = useT();
  const [opens, setOpens] = useState<string | null>(initial?.opens ?? null);
  const [closes, setCloses] = useState<string | null>(initial?.closes ?? null);
  // The month these payments count for; only kept while it is still one of the choices.
  const [payFor, setPayFor] = useState<string | null>(initial?.month ?? null);
  // Picking: "open" waits for the open date, "close" for the close date.
  const [step, setStep] = useState<"open" | "close">("open");
  const [view, setView] = useState(initial?.opens.slice(0, 7) ?? startMonth);

  const choices = opens ? payForChoices(opens, closes) : [];
  const month = fixedMonth ?? (payFor && choices.includes(payFor) ? payFor : choices.length === 1 ? choices[0] : null);
  const ready = !!(opens && closes && month);
  const warnings = ready && check ? check(month!, opens!, closes!) : [];

  const latestClose = opens ? lastDayOf(shiftMonth(opens.slice(0, 7), 1)) : null;
  // With a fixed month M: open from the 1st of the month before to the end of M; close from the 1st of M.
  const firstOpen = fixedMonth ? `${shiftMonth(fixedMonth, -1)}-01` : null;
  const lastOpen = fixedMonth ? lastDayOf(fixedMonth) : null;
  const canOpen = (d: string) => !fixedMonth || (d >= firstOpen! && d <= lastOpen!);
  const canClose = (d: string) => !!opens && d >= opens && d <= latestClose! && (!fixedMonth || d >= `${fixedMonth}-01`);

  function pick(d: string) {
    if (step === "close" && canClose(d)) {
      setCloses(d);
      setStep("open");
    } else if (canOpen(d)) {
      setOpens(d);
      setCloses(null);
      setStep("close");
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>{t("Cancel")}</Button>
          <Button loading={pending} disabled={!ready} onClick={() => ready && onConfirm(month!, opens!, closes!)}>
            {t("Confirm")}
          </Button>
        </>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-3 text-sm">
        <button
          type="button"
          onClick={() => setStep("open")}
          className={`rounded-lg border px-3 py-2 text-left ${step === "open" ? "border-blue-600 ring-2 ring-blue-600/30" : "border-slate-200"}`}
        >
          <span className="block text-xs text-slate-500">{t("Open date")}</span>
          <span className="font-semibold text-slate-900">{opens ? t.date(formatDate(opens)) : t("Pick a date")}</span>
        </button>
        <button
          type="button"
          onClick={() => opens && setStep("close")}
          className={`rounded-lg border px-3 py-2 text-left ${step === "close" ? "border-blue-600 ring-2 ring-blue-600/30" : "border-slate-200"}`}
        >
          <span className="block text-xs text-slate-500">{t("Close date")}</span>
          <span className="font-semibold text-slate-900">{closes ? t.date(formatDate(closes)) : step === "close" ? t("Pick a date") : "—"}</span>
        </button>
      </div>
      {opens && closes && (
        <div className="mb-3 space-y-2">
          <div className={`flex flex-wrap items-center gap-2 text-sm ${fixedMonth ? "hidden" : ""}`}>
            <span className="font-medium text-slate-700">{t("Pays for")}</span>
            {choices.map((m) => (
              <button
                key={m}
                type="button"
                disabled={pending}
                onClick={() => setPayFor(m)}
                aria-pressed={m === month}
                className={`rounded-full border px-3 py-1 font-semibold transition ${
                  m === month ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {t.date(monthName(m))}
              </button>
            ))}
          </div>
          {month ? (
            <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-700 dark:text-blue-400 dark:bg-blue-600/15">
              {t("Residents pay for {month} from {opens} to {closes}.", {
                month: t.date(monthName(month)),
                opens: t.date(formatDate(opens)),
                closes: t.date(formatDate(closes)),
              })}
            </p>
          ) : (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-400">
              {t("Which month are these payments for? Choose one above.")}
            </p>
          )}
          <WarningList warnings={warnings} />
        </div>
      )}

      <div className="mb-2 flex items-center justify-between">
        <Button variant="ghost" size="icon" onClick={() => setView((v) => shiftMonth(v, -1))} aria-label={t("Previous month")} title={t("Previous month")}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <p className="text-sm font-semibold text-slate-700">
          {t.date(monthName(view))} – {t.date(monthName(shiftMonth(view, 1)))}
        </p>
        <Button variant="ghost" size="icon" onClick={() => setView((v) => shiftMonth(v, 1))} aria-label={t("Next month")} title={t("Next month")}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {[view, shiftMonth(view, 1)].map((ym) => (
          <div key={ym}>
            <p className="mb-2 text-center text-sm font-semibold text-slate-700">{t.date(monthName(ym))}</p>
            <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
              {WEEKDAYS.map((w) => (
                <span key={w} className="py-1 font-medium text-slate-400">{t(w)}</span>
              ))}
              {monthCells(ym).map((d, i) => {
                if (!d) return <span key={`e${i}`} />;
                const edge = d === opens || d === closes;
                const inside = opens && closes && d > opens && d < closes;
                // While choosing the close date, days that cannot be the close date are faded (still clickable: they start over).
                const faded = step === "close" && !canClose(d);
                // A fixed month: days that can be neither the open nor the close date cannot be tapped.
                const blocked = !canOpen(d) && !(step === "close" && canClose(d));
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={pending || blocked}
                    onClick={() => pick(d)}
                    aria-pressed={edge}
                    aria-label={formatDate(d)}
                    className={`rounded-md py-1.5 tabular-nums transition ${
                      edge
                        ? "bg-blue-600 font-semibold text-white"
                        : inside
                          ? "bg-blue-50 text-blue-700 dark:text-blue-400 dark:bg-blue-600/15"
                          : blocked
                            ? "cursor-not-allowed text-slate-300 line-through"
                            : faded
                            ? "text-slate-400 hover:bg-slate-100"
                            : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        {step === "close" && latestClose
          ? t("Now pick the close date (up to {date}). Clicking an earlier day starts over.", { date: t.date(formatDate(latestClose)) })
          : fixedMonth
            ? t("Click the open date ({first} to {last}), then the close date.", { first: t.date(formatDate(firstOpen)), last: t.date(formatDate(lastOpen)) })
            : t("Click the open date, then the close date.")}
      </p>
      {extra && <div className="mt-4">{extra}</div>}
    </Modal>
  );
}

/**
 * The payment schedule every month follows, edited right on the card: choose a month,
 * the day residents can start paying for it and the last day, then Save. The dates
 * become a rule, e.g. December 25 Nov → 5 Dec = "opens on the 25th of the month before,
 * closes on the 5th", so January is 25 Dec → 5 Jan, and so on.
 */
export function DefaultScheduleForm({
  value,
  builtIn,
  exampleMonth,
  periods,
}: {
  value: PaymentDefault;
  builtIn: boolean;
  /** The months with their own dates, to check the new default against. */
  periods: PaymentPeriod[];
  /** The payment month residents are in now: chosen at first. */
  exampleMonth: string;
}) {
  const t = useT();
  const [month, setMonth] = useState(exampleMonth);
  const start = defaultPeriod(exampleMonth, value);
  const [opens, setOpens] = useState(start.opens);
  const [closes, setCloses] = useState(start.closes);
  const save = useAction(savePaymentDefault);
  const pending = save.pending;

  // The open day is in the month before or the month itself; the close day is in the
  // month itself or the month after, on or after the open day, at most the end of the
  // month after the open day's month.
  const firstOpen = `${shiftMonth(month, -1)}-01`;
  const lastOpen = lastDayOf(month);
  const opensOk = isDay(opens) && opens >= firstOpen && opens <= lastOpen;
  const latestClose = opensOk ? lastDayOf(shiftMonth(opens.slice(0, 7), 1)) : lastDayOf(shiftMonth(month, 1));
  const firstClose = opensOk && opens > `${month}-01` ? opens : `${month}-01`;
  const closesOk = isDay(closes) && closes >= firstClose && closes <= latestClose;
  const valid = opensOk && closesOk;

  const rule: Omit<PaymentDefault, "note"> | null = valid
    ? {
        opensDay: Number(opens.slice(8)),
        opensIn: opens.slice(0, 7) === month ? "same" : "previous",
        closesDay: Number(closes.slice(8)),
        closesIn: closes.slice(0, 7) === month ? "same" : "next",
      }
    : null;
  const changed =
    !!rule && (builtIn || rule.opensDay !== value.opensDay || rule.opensIn !== value.opensIn || rule.closesDay !== value.closesDay || rule.closesIn !== value.closesIn);
  const warnings = rule ? scheduleWarnings(upcomingWindows(shiftMonth(exampleMonth, -1), 8, periods, { ...rule, note: null })) : [];
  const nextExample = rule ? defaultPeriod(shiftMonth(month, 1), { ...rule, note: null }) : null;

  function chooseMonth(m: string) {
    setMonth(m);
    const p = defaultPeriod(m, value); // the dates the saved default gives that month
    setOpens(p.opens);
    setCloses(p.closes);
  }

  function onSave() {
    if (!rule) return;
    const fd = new FormData();
    fd.set("opensDay", String(rule.opensDay));
    fd.set("opensIn", rule.opensIn);
    fd.set("closesDay", String(rule.closesDay));
    fd.set("closesIn", rule.closesIn);
    fd.set("note", value.note ?? ""); // the saved message is kept as it is
    save.run(fd);
  }

  return (
    <form
      className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:bg-transparent"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <CalendarClock className="h-4 w-4 text-slate-500" />
        <p className="font-semibold text-slate-900">{t("Default schedule")}</p>
      </div>

      {/* Narrow fields side by side; each date's calendar opens exactly as wide as its field. */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[16rem_16rem_16rem_auto]">
        <Field label={t("Month")} htmlFor="def-month">
          <Select id="def-month" value={month} onChange={(e) => chooseMonth(e.target.value)} disabled={pending} className="font-medium">
            {/* The same months as Coming months. */}
            {comingMonths(exampleMonth).map((m) => (
              <option key={m} value={m}>
                {t.date(monthName(m))}
                {m === exampleMonth ? ` · ${t("Now")}` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={t("Open date")}
          htmlFor="def-opens"
          error={!opensOk ? [t("From {first} to {last}.", { first: t.date(formatDate(firstOpen)), last: t.date(formatDate(lastOpen)) })] : undefined}
        >
          <DatePicker id="def-opens" value={opens} min={firstOpen} max={lastOpen} onChange={setOpens} disabled={pending} invalid={!opensOk} />
        </Field>
        <Field
          label={t("Close date")}
          htmlFor="def-closes"
          error={opensOk && !closesOk ? [t("From {first} to {last}.", { first: t.date(formatDate(firstClose)), last: t.date(formatDate(latestClose)) })] : undefined}
        >
          <DatePicker id="def-closes" value={closes} min={firstClose} max={latestClose} onChange={setCloses} disabled={pending} invalid={opensOk && !closesOk} />
        </Field>
        {/* Save beside Close date: an empty line the height of a label keeps it level with the fields. */}
        <div className="space-y-1.5">
          <span aria-hidden className="hidden text-sm sm:block">&nbsp;</span>
          <Button type="submit" loading={save.pending} disabled={pending || !changed} className="w-full sm:w-auto">
            {t("Save")}
          </Button>
        </div>
      </div>

      {valid && (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-700 dark:text-blue-400 dark:bg-blue-600/15">
          {t("Residents pay for {month} from {opens} to {closes}.", {
            month: t.date(monthName(month)),
            opens: t.date(formatDate(opens)),
            closes: t.date(formatDate(closes)),
          })}{" "}
          {nextExample &&
            t("Every month follows the same days: {next} is {opens} → {closes}.", {
              next: t.date(monthName(nextExample.month)),
              opens: t.date(formatDate(nextExample.opens)),
              closes: t.date(formatDate(nextExample.closes)),
            })}
        </p>
      )}
      <WarningList warnings={warnings} />
      {value.note && <p className="text-xs text-slate-500">{t("Message: “{note}”", { note: value.note })}</p>}
    </form>
  );
}

/** A real calendar date written YYYY-MM-DD (what a date input gives). */
function isDay(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

export type ScheduleItem = {
  /** The month the payments count as (YYYY-MM): the open date's month. */
  month: string;
  opens: string;
  closes: string;
  note: string | null;
};

/**
 * The pop-up for one month's own dates. The month is fixed (chosen first), so a month
 * has at most one schedule: `existing` = it has its own dates now (they are changed),
 * otherwise they are added, starting from the default's dates for that month.
 */
function ScheduleDialog({
  item,
  existing,
  onClose,
  items,
  def,
}: {
  item: ScheduleItem;
  existing: boolean;
  onClose: () => void;
  /** All months with their own dates, to check the new dates against their neighbours. */
  items: ScheduleItem[];
  def: PaymentDefault;
}) {
  const t = useT();
  const save = useAction(savePaymentPeriod, { onSuccess: onClose });
  const month = item.month;
  const others = items.filter((p) => p.month !== month);
  return (
    <RangePickerModal
      open
      onClose={() => !save.pending && onClose()}
      startMonth={item.opens.slice(0, 7)}
      initial={item}
      fixedMonth={month}
      pending={save.pending}
      title={t(existing ? "Change dates for {month}" : "Add dates for {month}", { month: t.date(monthName(month)) })}
      description={t("Pick the day residents can start paying for {month}, then the last day. This replaces the default schedule for {month} only.", { month: t.date(monthName(month)) })}
      check={(m, opens, closes) => scheduleWarnings(upcomingWindows(shiftMonth(m, -1), 3, [...others, { month: m, opens, closes }], def))}
      onConfirm={(m, opens, closes) => {
        const fd = new FormData();
        fd.set("month", m);
        fd.set("opens", opens);
        fd.set("closes", closes);
        fd.set("note", existing ? (item.note ?? "") : ""); // the saved message is kept as it is
        if (existing) fd.set("replaces", m); // allowed to overwrite only its own dates
        save.run(fd);
      }}
    />
  );
}

/**
 * The next months as residents will see them, each with Edit and Delete side by side.
 * Six months at first (more if a later month has its own dates); "Add month" lists one
 * more each time, so dates can be set further ahead.
 * Edit gives the month its own dates (or changes them); Delete removes its own dates so
 * it follows the default again (they stay in the history). A month that follows the
 * default has nothing to delete, so its Delete is greyed out.
 */
export function ComingMonths({
  payMonth,
  today,
  items,
  def,
}: {
  /** The payment month residents are in now: the first month listed. */
  payMonth: string;
  today: string;
  /** All months with their own dates. */
  items: ScheduleItem[];
  def: PaymentDefault;
}) {
  const t = useT();
  const [editing, setEditing] = useState<(PaymentPeriod & { custom: boolean }) | null>(null);
  // Enough months to reach the last one with its own dates, so none is hidden after a reload.
  const [count, setCount] = useState(() => {
    const months = items.map((p) => p.month).filter((m) => m >= payMonth);
    const last = months.length ? months.reduce((a, b) => (a > b ? a : b)) : payMonth;
    const [y1, m1] = payMonth.split("-").map(Number);
    const [y2, m2] = last.split("-").map(Number);
    return Math.min(MAX_COMING_MONTHS, Math.max(COMING_MONTHS, (y2 - y1) * 12 + (m2 - m1) + 1));
  });
  const windows = upcomingWindows(payMonth, count, items, def);
  // From the month before the first one listed, so a gap or overlap with it shows too.
  const warnings = scheduleWarnings(upcomingWindows(shiftMonth(payMonth, -1), count + 1, items, def));
  const ownMonths = windows.filter((w) => w.custom).map((w) => w.month);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-800">{t("Coming months")}</p>
          <p className="text-xs text-slate-500">{t("What residents will see for each month.")}</p>
        </div>
        {/* Every listed month back to the default schedule (their own dates stay in the history). */}
        {ownMonths.length > 0 ? (
          <ConfirmAction
            action={resetPaymentPeriods.bind(null, ownMonths)}
            title={t("Reset all coming months to the default?")}
            description={t("{months} will follow the default schedule again. Their dates stay saved in the history.", {
              months: ownMonths.map((m) => t.date(monthName(m))).join(", "),
            })}
            confirmLabel={t("Reset to default")}
            confirmVariant="danger"
            variant="secondary"
            size="sm"
          >
            <RotateCcw className="h-4 w-4" /> {t("Reset to default")}
          </ConfirmAction>
        ) : (
          <Button size="sm" variant="secondary" disabled title={t("Every month already follows the default schedule.")}>
            <RotateCcw className="h-4 w-4" /> {t("Reset to default")}
          </Button>
        )}
      </div>
      <WarningList warnings={warnings} />
      <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
        {windows.map((w) => {
          const label = t.date(monthName(w.month));
          return (
            <li key={w.month} className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-900">{label}</span>
                  {w.custom ? <Badge tone="purple">{t("Own dates")}</Badge> : <Badge>{t("Default")}</Badge>}
                  {today < w.opens ? null : today > w.closes ? <Badge tone="gray">{t("Closed")}</Badge> : <Badge tone="green">{t("Open now")}</Badge>}
                </div>
                <p className="text-slate-700">
                  {t("Pay from {opens} to {closes}", { opens: t.date(formatDate(w.opens)), closes: t.date(formatDate(w.closes)) })}
                </p>
                {w.custom && w.note && <p className="truncate text-xs text-slate-500">“{w.note}”</p>}
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditing(w)}>
                  <Pencil className="h-4 w-4" /> {t("Edit")}
                </Button>
                {w.custom ? (
                  <ConfirmAction
                    action={clearPaymentPeriod.bind(null, w.month)}
                    title={t("Delete the dates for {month}?", { month: label })}
                    description={t("{month} will follow the default schedule again. Its dates stay saved in the history.", { month: label })}
                    confirmLabel={t("Delete")}
                    confirmVariant="danger"
                    variant="danger"
                    size="sm"
                  >
                    <Trash2 className="h-4 w-4" /> {t("Delete")}
                  </ConfirmAction>
                ) : (
                  <Button size="sm" variant="secondary" disabled title={t("This month follows the default schedule: nothing to delete.")}>
                    <Trash2 className="h-4 w-4" /> {t("Delete")}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => setCount((c) => Math.min(MAX_COMING_MONTHS, c + 1))}
        disabled={count >= MAX_COMING_MONTHS}
        title={count >= MAX_COMING_MONTHS ? t("You can plan up to {count} months ahead.", { count: MAX_COMING_MONTHS }) : undefined}
      >
        <Plus className="h-4 w-4" /> {t("Add month")}
      </Button>
      {editing && (
        <ScheduleDialog
          key={editing.month}
          item={{ month: editing.month, opens: editing.opens, closes: editing.closes, note: editing.custom ? (editing.note ?? null) : null }}
          existing={editing.custom}
          items={items}
          def={def}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

export type HistoryEntry = {
  id: number;
  action: "saved" | "removed" | "default_saved" | "default_reset";
  month: string | null;
  opens: string | null;
  closes: string | null;
  rule: { opensDay: number; opensIn: "previous" | "same"; closesDay: number; closesIn: "same" | "next" } | null;
  admin: string | null;
  /** When, already formatted (e.g. "29 Nov 2026, 14:05"). */
  at: string;
};

/** Every schedule change, newest first, kept for good (also removed dates). Folded away until opened. */
export function ScheduleHistory({ rows }: { rows: HistoryEntry[] }) {
  const t = useT();
  if (rows.length === 0) return null;
  const what = (r: HistoryEntry) => {
    const month = r.month ? t.date(monthName(r.month)) : "";
    const dates = r.opens && r.closes ? t("{opens} → {closes}", { opens: t.date(formatDate(r.opens)), closes: t.date(formatDate(r.closes)) }) : "";
    switch (r.action) {
      case "saved":
        return t("{month}: own dates set, {dates}", { month, dates });
      case "removed":
        return t("{month}: own dates removed ({dates}), follows the default", { month, dates });
      case "default_saved": {
        const rule = r.rule;
        if (!rule) return t("Default schedule changed");
        const example = defaultPeriod("2027-01", { ...rule, note: null });
        return t("Default schedule changed: January is {opens} → {closes}", { opens: t.date(formatDate(example.opens)), closes: t.date(formatDate(example.closes)) });
      }
      default:
        return t("Default schedule reset to the built-in one");
    }
  };
  return (
    <details className="group rounded-lg border border-slate-200">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-slate-800">
        <span className="flex items-center gap-2">
          <History className="h-4 w-4 text-slate-500" /> {t("History")} <Badge>{rows.length}</Badge>
        </span>
        <ChevronRight className="h-4 w-4 text-slate-400 transition group-open:rotate-90" />
      </summary>
      <ul className="divide-y divide-slate-200 border-t border-slate-200 text-sm">
        {rows.map((r) => (
          <li key={r.id} className="space-y-0.5 px-4 py-2.5">
            <p className="text-slate-800">{what(r)}</p>
            <p className="text-xs text-slate-500">
              {t.date(r.at)} · {r.admin ?? t("Removed administrator")}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The message residents see when a month's payment time has ended, e.g. who to call. */
export function ClosedMessageForm({ saved }: { saved: string | null }) {
  const t = useT();
  const start = saved ?? DEFAULT_CLOSED_MESSAGE;
  const [text, setText] = useState(start);
  const { run, pending, fieldErrors } = useAction(savePaymentClosedMessage);
  const changed = text.trim() !== start;
  return (
    <form
      className="space-y-3 rounded-lg border border-slate-200 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData();
        fd.set("message", text.trim() === DEFAULT_CLOSED_MESSAGE ? "" : text);
        run(fd);
      }}
    >
      <Field
        label={t("Message when payment time has ended")}
        htmlFor="closed-message"
        error={fieldErrors.message}
        hint={t("Residents see this when a month's payment time has ended or payments are closed. Every month uses it.")}
      >
        <Textarea id="closed-message" rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder={DEFAULT_CLOSED_MESSAGE} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={changed ? "primary" : "secondary"} loading={pending} disabled={!changed || !text.trim()}>
          {t("Save")}
        </Button>
        {text.trim() !== DEFAULT_CLOSED_MESSAGE && (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setText(DEFAULT_CLOSED_MESSAGE)}>
            {t("Use default text")}
          </Button>
        )}
      </div>
    </form>
  );
}

export function NewAdminButton() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { run, pending, fieldErrors } = useAction(createAdmin, { onSuccess: () => setOpen(false) });
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <UserPlus className="h-3.5 w-3.5" /> {t("Add administrator")}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t("Add administrator")}
        description={t("They sign in with the username (or email) and this password.")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
            <Button type="submit" form="new-admin-form" loading={pending}>{t("Create")}</Button>
          </>
        }
      >
        <form
          id="new-admin-form"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(new FormData(e.currentTarget));
          }}
        >
          <Field label={t("Username")} htmlFor="na-username" required error={fieldErrors.username} hint={t("Used to sign in. 3–32 characters: letters, numbers, . _ -")}>
            <Input id="na-username" name="username" autoComplete="off" autoCapitalize="none" required />
          </Field>
          <Field label={t("Email")} htmlFor="na-email" required error={fieldErrors.email}>
            <Input id="na-email" name="email" type="email" required />
          </Field>
          <Field label={t("Role")} htmlFor="na-role" error={fieldErrors.role}>
            <Select id="na-role" name="role" defaultValue="admin">
              <option value="admin">{t("Administrator")}</option>
              <option value="super_admin">{t("Super administrator (can manage admins)")}</option>
            </Select>
          </Field>
          <Field label={t("Password")} htmlFor="na-pw" required error={fieldErrors.password} hint={t("At least 12 characters. Click Generate for a strong one, then send it to them.")}>
            <PasswordInput id="na-pw" required />
          </Field>
        </form>
      </Modal>
    </>
  );
}

export function EditAdminButton({ admin, isSelf }: { admin: Admin; isSelf: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const formId = `edit-admin-${admin.id}`;
  const { run, pending, fieldErrors } = useAction(updateAdmin.bind(null, admin.id), { onSuccess: () => setOpen(false) });
  return (
    <>
      <Button size="icon" variant="ghost" onClick={() => setOpen(true)} aria-label={t("Edit {name}", { name: admin.username })} title={t("Edit")}>
        <Pencil className="h-4 w-4" />
      </Button>
      <Modal
        open={open}
        onClose={() => !pending && setOpen(false)}
        title={t("Edit {name}", { name: admin.username })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>{t("Cancel")}</Button>
            <Button type="submit" form={formId} loading={pending}>{t("Save")}</Button>
          </>
        }
      >
        <form
          id={formId}
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(new FormData(e.currentTarget));
          }}
        >
          <Field label={t("Username")} htmlFor={`${formId}-username`} required error={fieldErrors.username} hint={t("Used to sign in. 3–32 characters: letters, numbers, . _ -")}>
            <Input id={`${formId}-username`} name="username" defaultValue={admin.username} autoComplete="off" autoCapitalize="none" required />
          </Field>
          <Field label={t("Email")} htmlFor={`${formId}-email`} required error={fieldErrors.email} hint={t("Also changes the email they sign in with.")}>
            <Input id={`${formId}-email`} name="email" type="email" defaultValue={admin.email} required />
          </Field>
          <Field
            label={t("Role")}
            htmlFor={`${formId}-role`}
            error={fieldErrors.role}
            hint={isSelf ? t("You cannot change your own role.") : undefined}
          >
            <Select id={`${formId}-role`} name="role" defaultValue={admin.role} disabled={isSelf}>
              <option value="admin">{t("Administrator")}</option>
              <option value="super_admin">{t("Super administrator (can manage admins)")}</option>
            </Select>
          </Field>
          <Field label={t("New password")} htmlFor={`${formId}-pw`} error={fieldErrors.password} hint={t("Leave blank to keep the current password.")}>
            <PasswordInput id={`${formId}-pw`} />
          </Field>
        </form>
      </Modal>
    </>
  );
}

/** Month picker + download link for the full Excel report. "all" = every month. */
export function ExportReportForm({ months }: { months: { value: string; label: string }[] }) {
  const t = useT();
  const [month, setMonth] = useState("all");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select aria-label={t("Month")} value={month} onChange={(e) => setMonth(e.target.value)} wrapperClassName="w-44" className="font-medium">
        <option value="all">{t("All months")}</option>
        {months.map((o) => (
          <option key={o.value} value={o.value}>{t.date(o.label)}</option>
        ))}
      </Select>
      <a href={`/settings/export?month=${month}`} className={buttonClasses("primary")} download>
        <FileSpreadsheet className="h-4 w-4" /> {t(month === "all" ? "Export all (Excel)" : "Export month (Excel)")}
      </a>
    </div>
  );
}
