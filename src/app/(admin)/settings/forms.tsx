"use client";

import { useState } from "react";
import { CalendarClock, FileSpreadsheet, Pencil, UserPlus, Wand2 } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useAction } from "@/components/ui/use-action";
import { createAdmin, savePaymentClosedMessage, savePaymentDefault, updateAdmin, updateMonthlyFee } from "./actions";
import {
  DEFAULT_CLOSED_MESSAGE,
  monthName,
  openMonths,
  currentPayMonth,
  ruleFromSimple,
  shiftMonth,
  simpleFromRule,
  GRACE_CHOICES,
  upcomingWindows,
  type PaymentDefault,
  type PaymentPeriod,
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

/**
 * The one payment schedule every month follows, as two plain questions: how many extra
 * days students have after a month ends, and whether they can also pay next month early.
 * Below: what students can pay today, and this month's and next month's dates.
 * A default saved some other way (e.g. the 2nd → the 2nd), or months once given their own
 * dates, are shown; Save replaces them, so every month follows this schedule.
 */
export function DefaultScheduleForm({
  value,
  builtIn,
  periods,
  today,
}: {
  value: PaymentDefault;
  builtIn: boolean;
  /** Months once given their own dates: Save removes them. */
  periods: PaymentPeriod[];
  /** Today in Phnom Penh (YYYY-MM-DD). */
  today: string;
}) {
  const t = useT();
  const saved = simpleFromRule(value);
  const [graceDays, setGraceDays] = useState(saved?.graceDays ?? 0);
  const [payAhead, setPayAhead] = useState(saved?.payAhead ?? value.opensIn === "previous");
  const save = useAction(savePaymentDefault);
  const pending = save.pending;

  const rule: PaymentDefault = { ...ruleFromSimple({ graceDays, payAhead }), note: value.note };
  const calMonth = today.slice(0, 7);
  // Months with their own dates that still matter (this month or later): Save removes them.
  const ownMonths = periods.map((p) => p.month).filter((m) => m >= shiftMonth(calMonth, -1));
  const changed = builtIn || !saved || saved.graceDays !== graceDays || saved.payAhead !== payAhead || periods.length > 0;

  // As it will be after Save (no month keeps its own dates): what can be paid today, this month and next month.
  const payable = openMonths(today, [], rule);
  // "This month" with the chosen rule: still last month during its extra days (1–3 Jan = December).
  const thisMonth = currentPayMonth(today, [], rule);
  const preview = upcomingWindows(thisMonth, 2, [], rule);
  const savedExample = upcomingWindows(calMonth, 1, [], value)[0];
  // The offered choices, plus the saved number if it is another one.
  const graceChoices = [...new Set([...GRACE_CHOICES, graceDays])].sort((a, b) => a - b);
  const graceLabel = (d: number) => (d === 0 ? t("No extra days") : t(d === 1 ? "{n} day" : "{n} days", { n: d }));
  // An example with the chosen days: this month's dates.
  const example = preview[0];
  // Each month is shown as its own month (1st → last day, plus any extra days). With "pay next
  // month early" it opens on the 1st of the month before: shown as a note, not as a two-month span.
  const monthStart = (ym: string) => `${ym}-01`;

  function onSave() {
    const fd = new FormData();
    fd.set("graceDays", String(graceDays));
    fd.set("payAhead", payAhead ? "1" : "0");
    fd.set("note", value.note ?? ""); // the saved message is kept as it is
    save.run(fd);
  }

  const choice = (on: boolean, title: string, text: string, pick: () => void) => (
    <label
      className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm transition ${
        on ? "border-blue-600 bg-blue-50 ring-2 ring-blue-600/20 dark:bg-blue-600/15" : "border-slate-200 bg-surface hover:bg-slate-50"
      }`}
    >
      <input type="radio" name="payAhead" checked={on} onChange={pick} disabled={pending} className="mt-0.5 h-4 w-4 accent-blue-600" />
      <span>
        <span className="block font-semibold text-slate-900">{title}</span>
        <span className="block text-slate-600">{text}</span>
      </span>
    </label>
  );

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
        <p className="w-full text-xs text-slate-500">{t("Set it once: every month follows it. For a student who pays late, use Late payments.")}</p>
      </div>

      {!saved && !builtIn && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-400">
          {t("The saved default was set another way: {month} is {opens} → {closes}. Saving here replaces it.", {
            month: t.date(monthName(savedExample.month)),
            opens: t.date(formatDate(savedExample.opens)),
            closes: t.date(formatDate(savedExample.closes)),
          })}
        </p>
      )}
      {ownMonths.length > 0 && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-400">
          {t("{months} had dates set one by one. Saving removes them, so every month follows this schedule.", {
            months: ownMonths.map((m) => t.date(monthName(m))).join(", "),
          })}
        </p>
      )}

      <Field
        label={t("Students can still pay after the month ends")}
        htmlFor="def-grace"
        hint={t("Each month is its calendar month. Example: {month} can be paid from {opens} to {closes}.", {
          month: t.date(monthName(example.month)),
          opens: t.date(formatDate(monthStart(example.month))),
          closes: t.date(formatDate(example.closes)),
        })}
      >
        <Select id="def-grace" value={String(graceDays)} onChange={(e) => setGraceDays(Number(e.target.value))} disabled={pending} wrapperClassName="max-w-[16rem]" className="font-medium">
          {graceChoices.map((d) => (
            <option key={d} value={d}>
              {graceLabel(d)}
            </option>
          ))}
        </Select>
      </Field>

      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-medium text-slate-700">{t("Can students also pay next month early?")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {choice(!payAhead, t("No, only this month"), t("Students pay one month at a time."), () => setPayAhead(false))}
          {choice(payAhead, t("Yes, this month and next month"), t("Each month opens one month early, so students can pay both at the same time."), () => setPayAhead(true))}
        </div>
      </fieldset>

      <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:border-blue-500/30 dark:bg-blue-600/15 dark:text-blue-300">
        <p className="font-semibold">{t("What students will see")}</p>
        <p className="mt-0.5">
          {payable.length
            ? t("Today ({date}): can pay {months}.", { date: t.date(formatDate(today)), months: payable.map((m) => t.date(monthName(m))).join(", ") })
            : t("Today ({date}): nothing can be paid.", { date: t.date(formatDate(today)) })}
        </p>
        {changed && <p className="mt-1.5 text-xs font-medium">{t("After you save:")}</p>}
        <ul className="mt-1 space-y-0.5">
          {preview.map((w) => (
            <li key={w.month} className="flex flex-wrap items-center gap-1.5">
              <span className="w-32 font-medium">{t.date(monthName(w.month))}</span>
              <span className="tabular-nums">{t.date(formatDate(monthStart(w.month)))} → {t.date(formatDate(w.closes))}</span>
              {/* A matching pair on the blue box: this month solid blue, next month outlined in blue. */}
              {w.month === thisMonth && (
                <span className="inline-flex items-center rounded-full bg-blue-600 px-2 py-0.5 text-xs font-medium text-white ring-1 ring-inset ring-blue-600 dark:bg-blue-500 dark:ring-blue-500">
                  {t("This month")}
                </span>
              )}
              {w.month === shiftMonth(thisMonth, 1) && (
                <span className="inline-flex items-center rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-600/40 dark:text-blue-300 dark:ring-blue-400/50">
                  {t("Next month")}
                </span>
              )}
              {w.month !== thisMonth && w.opens < monthStart(w.month) && (
                <span className="text-xs">· {t("Can pay early from {date}", { date: t.date(formatDate(w.opens)) })}</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={save.pending} disabled={pending || !changed}>
          {t("Save")}
        </Button>
        {!changed && <span className="text-xs text-slate-500">{t("This is the saved schedule.")}</span>}
      </div>
      {value.note && <p className="text-xs text-slate-500">{t("Message: “{note}”", { note: value.note })}</p>}
    </form>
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
