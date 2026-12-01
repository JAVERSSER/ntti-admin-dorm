"use client";

import { useState } from "react";
import { CalendarX, FileSpreadsheet, Pencil, UserPlus, Wand2, X } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useAction } from "@/components/ui/use-action";
import { createAdmin, updateAdmin, updateMonthlyFee, updatePaymentClosedDays } from "./actions";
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

/** The date (YYYY-MM-DD) n days after `day`. */
function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Pick the days (e.g. 2 Dec) on which residents cannot pay, plus an optional note shown to them.
 * One click closes today or tomorrow; picking a date adds it. Every add or remove is saved at once.
 */
export function ClosedDaysForm({ dates: saved, note: savedNote, today }: { dates: string[]; note: string | null; today: string }) {
  const t = useT();
  const tomorrow = addDays(today, 1);
  const [dates, setDates] = useState<string[]>(saved);
  const [note, setNote] = useState(savedNote ?? "");
  const { run, pending, fieldErrors } = useAction(updatePaymentClosedDays);
  const noteChanged = note.trim() !== (savedNote ?? "").trim();

  function save(next: string[], nextNote = note) {
    const fd = new FormData();
    next.forEach((d) => fd.append("dates", d));
    fd.set("note", nextNote);
    run(fd);
  }
  function add(day: string) {
    if (!day || day < today || dates.includes(day)) return;
    const next = [...dates, day].sort();
    setDates(next);
    save(next);
  }
  function remove(day: string) {
    const next = dates.filter((x) => x !== day);
    setDates(next);
    save(next);
  }
  const label = (d: string) => (d === today ? t("today") : d === tomorrow ? t("tomorrow") : null);

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{t("Close payments on")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={() => add(today)} disabled={pending || dates.includes(today)}>
            <CalendarX className="h-4 w-4" /> {t("Today")}
          </Button>
          <Button type="button" variant="secondary" onClick={() => add(tomorrow)} disabled={pending || dates.includes(tomorrow)}>
            <CalendarX className="h-4 w-4" /> {t("Tomorrow")}
          </Button>
          <span className="text-sm text-slate-500">{t("or another day:")}</span>
          <Input
            id="closed-pick"
            type="date"
            min={today}
            value=""
            disabled={pending}
            aria-label={t("Add a closed day")}
            className="w-auto"
            onChange={(e) => add(e.target.value)}
          />
        </div>
        <p className="text-xs text-slate-500">{t("Residents cannot make a payment QR on these days (Phnom Penh time). Changes are saved right away.")}</p>
        {fieldErrors.dates && <p className="text-sm text-red-600">{t(fieldErrors.dates[0])}</p>}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{t("Closed days")}</p>
        {dates.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-500">{t("No closed days. Residents can pay every day.")}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {dates.map((d) => (
              <li key={d} className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-3 pr-1 text-sm font-medium ring-1 ring-inset ${d === today ? "bg-red-50 text-red-700 ring-red-600/20 dark:text-red-400" : "bg-amber-50 text-amber-800 ring-amber-600/20 dark:text-amber-300"}`}>
                <CalendarX className="h-3.5 w-3.5" />
                {t.date(formatDate(d))}
                {label(d) && <span className="text-xs">({label(d)})</span>}
                <button
                  type="button"
                  onClick={() => remove(d)}
                  disabled={pending}
                  className="rounded-full p-1 hover:bg-black/10 disabled:opacity-50"
                  aria-label={t("Remove {name}", { name: formatDate(d) })}
                  title={t("Open payments again on this day")}
                >
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save(dates);
        }}
      >
        <Field label={t("Message for residents (optional)")} htmlFor="closed-note" error={fieldErrors.note} hint={t("Shown on the payment page on a closed day.")}>
          <Textarea id="closed-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("e.g. The office is closed today. Please pay tomorrow.")} />
        </Field>
        <Button type="submit" variant={noteChanged ? "primary" : "secondary"} loading={pending} disabled={!noteChanged}>
          {t("Save message")}
        </Button>
      </form>
    </div>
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
