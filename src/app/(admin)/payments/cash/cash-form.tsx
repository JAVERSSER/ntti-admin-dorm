"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, HandCoins } from "lucide-react";
import { MANUAL_METHODS, type ManualMethod } from "@/lib/validation";
import { cn } from "@/components/ui/cn";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { DatePicker } from "@/components/ui/date-picker";
import { MonthPicker } from "@/components/ui/month-picker";
import { useAction } from "@/components/ui/use-action";
import type { CashFormOptions } from "@/lib/cash-options";
import { recordCashPayment, type CashRecorded } from "./actions";
import { ReceiptActions } from "../receipt-actions";
import { StudentNameSelect } from "../student-name-select";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/i18n/client";

/**
 * "Add payment manually": cash at the office, a bank transfer to the office's account, or other.
 * Any month can be chosen, also one whose payment time has ended (then it is recorded as late).
 */
export function RecordCashButton({ options, variant = "secondary", className }: { options: CashFormOptions; variant?: "primary" | "secondary"; className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState("");
  const [grade, setGrade] = useState("");
  const [school, setSchool] = useState("");
  const [month, setMonth] = useState(options.payMonth);
  const [receivedOn, setReceivedOn] = useState(options.today);
  const [method, setMethod] = useState<ManualMethod>("cash");
  // After saving: the receipt step, until the pop-up is closed.
  const [done, setDone] = useState<CashRecorded | null>(null);
  const { run, pending, fieldErrors, setFieldErrors } = useAction(recordCashPayment, {
    onSuccess: (data) => {
      setGrade("");
      setSchool("");
      if (data) setDone(data);
      else setOpen(false);
    },
  });
  function close() {
    setOpen(false);
    setDone(null);
    setFieldErrors({});
  }
  const formId = "cash-form";
  const roomResidents = options.residents.filter((r) => r.room === room);
  const chosenMonth = options.months.find((m) => m.value === month);
  const late = !!chosenMonth && receivedOn > chosenMonth.closes;

  function onName(v: string) {
    // A name from the resident list fills grade and school (still editable).
    const r = roomResidents.find((x) => x.name.toLowerCase() === v.trim().toLowerCase());
    // Only values on the Setup lists can be chosen; anything else is left for the admin to pick.
    if (r?.grade && options.grades.includes(r.grade)) setGrade(r.grade);
    if (r?.institution && options.schools.some((sc) => sc.value === r.institution)) setSchool(r.institution);
  }

  return (
    <>
      <Button variant={variant} className={className} onClick={() => setOpen(true)}>
        <HandCoins className="h-4 w-4" /> {t("Add payment manually")}
      </Button>
      <Modal
        open={open}
        onClose={close}
        title={t(done ? "Payment recorded" : "Add payment manually")}
        description={done ? undefined : t("A payment the office received itself: cash, a bank transfer, or other. It is saved as approved. Closed months can be chosen too; the payment is then marked late.")}
        footer={
          done ? (
            <>
              <Button variant="secondary" onClick={() => setDone(null)}>{t("Record another")}</Button>
              <Button onClick={close}>{t("Done")}</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={close}>{t("Cancel")}</Button>
              <Button type="submit" form={formId} loading={pending}>{t("Save payment")}</Button>
            </>
          )
        }
      >
        {done ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
              <div className="min-w-0 text-sm">
                <p className="font-semibold text-slate-900">{done.studentName}</p>
                <p className="text-slate-700">
                  {done.monthLabel} · {done.amount}
                </p>
                {done.receiptNo && (
                  <p className="mt-2 text-xs text-slate-600">
                    {t("Receipt no.")} <span className="font-mono text-base font-bold text-slate-900">{done.receiptNo}</span>
                  </p>
                )}
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  {t("Reference")} <span className="font-mono font-semibold text-slate-900">{done.reference}</span>
                  <Badge tone="blue">{t(MANUAL_METHODS.find((m) => m.value === done.method)?.label ?? "Cash")}</Badge>
                  {done.late && <Badge tone="purple">{t("Late")}</Badge>}
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-600">{t("Give the resident their receipt: download it to print or send, or copy the link and send it to them.")}</p>
            <ReceiptActions url={done.receiptUrl} size="md" />
          </div>
        ) : (
        <form
          id={formId}
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(new FormData(e.currentTarget));
          }}
        >
          <input type="hidden" name="method" value={method} />
          <fieldset>
            <legend className="mb-1.5 block text-sm font-medium text-slate-700">{t("Paid by")}</legend>
            <div role="radiogroup" className="grid grid-cols-3 gap-2">
              {MANUAL_METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={method === m.value}
                  onClick={() => setMethod(m.value)}
                  className={cn(
                    "min-h-10 rounded-lg border px-1.5 py-2 text-sm font-medium leading-tight transition sm:px-3",
                    method === m.value ? "border-blue-500 bg-blue-50 text-blue-700 dark:text-blue-300" : "border-slate-300 text-slate-700 hover:bg-slate-50",
                  )}
                >
                  {t(m.label)}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("Paying for")} htmlFor={`${formId}-month`} required error={fieldErrors.for_month}>
              {/* options.months is one unbroken run (newest first), so its ends are the picker's limits. */}
              <MonthPicker
                value={month}
                onChange={setMonth}
                min={options.months[options.months.length - 1]?.value}
                max={options.months[0]?.value}
              />
              <input type="hidden" id={`${formId}-month`} name="for_month" value={month} />
            </Field>
            <Field label={t("Date received")} htmlFor={`${formId}-date`} required error={fieldErrors.received_on}>
              <DatePicker id={`${formId}-date`} min={options.minDate} max={options.today} value={receivedOn} onChange={setReceivedOn} invalid={!!fieldErrors.received_on} />
              <input type="hidden" name="received_on" value={receivedOn} />
            </Field>
          </div>
          {chosenMonth && (
            <p className={late ? "flex gap-2 rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-800 dark:text-orange-300" : "text-xs text-slate-500"}>
              {late && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
              {late
                ? t("After the last day to pay ({date}): this payment will be recorded as late.", { date: t.date(chosenMonth.closesLabel) })
                : t("Last day to pay for this month: {date}", { date: t.date(chosenMonth.closesLabel) })}
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("Room")} htmlFor={`${formId}-room`} required error={fieldErrors.room}>
              <Select
                id={`${formId}-room`}
                name="room"
                value={room}
                onChange={(e) => {
                  setRoom(e.target.value);
                }}
                required
              >
                <option value="" disabled>{t("Choose a room")}</option>
                {options.rooms.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </Select>
            </Field>
            <Field label={t("Resident name")} htmlFor={`${formId}-name`} required error={fieldErrors.student_name}>
              <StudentNameSelect key={room} id={`${formId}-name`} names={roomResidents.map((r) => r.name)} roomChosen={!!room} invalid={!!fieldErrors.student_name} onChange={onName} />
            </Field>
            <Field label={t("Grade")} htmlFor={`${formId}-grade`} required error={fieldErrors.grade}>
              <Select id={`${formId}-grade`} name="grade" value={grade} onChange={(e) => setGrade(e.target.value)} required>
                <option value="" disabled>{t("Choose a grade")}</option>
                {options.grades.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </Select>
            </Field>
            <Field label={t("Student at")} htmlFor={`${formId}-school`} required error={fieldErrors.institution}>
              <Select id={`${formId}-school`} name="institution" value={school} onChange={(e) => setSchool(e.target.value)} required>
                <option value="" disabled>{t("Choose a school")}</option>
                {options.schools.map((sc) => (
                  <option key={sc.value} value={sc.value}>{sc.label}</option>
                ))}
              </Select>
            </Field>
          </div>
          {method !== "cash" && (
            <Field label={t(method === "bank" ? "Bank transaction ID" : "Proof or reference")} htmlFor={`${formId}-ref`} error={fieldErrors.transfer_ref} hint={t("Optional, but helps find it later")}>
              <Input id={`${formId}-ref`} name="transfer_ref" maxLength={80} autoComplete="off" />
            </Field>
          )}
          <Field label={t("Amount received (USD)")} htmlFor={`${formId}-amount`} required error={fieldErrors.amount}>
            <Input id={`${formId}-amount`} name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" defaultValue={options.fee ?? undefined} required />
          </Field>
          <Field label={t("Note")} htmlFor={`${formId}-note`} error={fieldErrors.note} hint={t("e.g. Receipt book no. 12, paid by parent")}>
            <Textarea id={`${formId}-note`} name="note" rows={2} maxLength={300} />
          </Field>
        </form>
        )}
      </Modal>
    </>
  );
}
