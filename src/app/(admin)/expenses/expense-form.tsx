"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { DatePicker } from "@/components/ui/date-picker";
import { MonthPicker } from "@/components/ui/month-picker";
import { useAction } from "@/components/ui/use-action";
import { SelectOrType } from "@/components/ui/select-or-type";
import { categoryLabel, isBuiltinCategory } from "@/lib/expense-categories";
import { saveExpense } from "./actions";
import type { DormExpense } from "@/lib/types";
import { useT } from "@/i18n/client";

export function ExpenseFormButton({
  expense,
  categories,
  defaultMonth,
  today,
}: {
  expense?: DormExpense;
  /** Categories to offer: built-in keys and the ones typed on earlier expenses. */
  categories: string[];
  /** YYYY-MM preselected for a new expense. */
  defaultMonth: string;
  /** YYYY-MM-DD in dormitory time. */
  today: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [spentOn, setSpentOn] = useState(expense?.spent_on ?? today);
  const [forMonth, setForMonth] = useState(expense?.for_month.slice(0, 7) ?? defaultMonth);
  const { run, pending, fieldErrors, setFieldErrors } = useAction(saveExpense, { onSuccess: () => setOpen(false) });
  const formId = `expense-form-${expense?.id ?? "new"}`;

  return (
    <>
      {expense ? (
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label={t("Edit {name}", { name: expense.title })}>
          <Pencil className="h-3.5 w-3.5" /> {t("Edit")}
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> {t("Add expense")}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setFieldErrors({});
        }}
        title={t(expense ? "Edit expense" : "Add expense")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
            <Button type="submit" form={formId} loading={pending}>{t("Save")}</Button>
          </>
        }
      >
        <form
          id={formId}
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(expense?.id ?? null, new FormData(e.currentTarget));
          }}
        >
          {/* Same order as the list's columns: Name → Category → Remark → Amount; then date, month and note. */}
          <Field label={t("Name")} htmlFor={`${formId}-payee_name`} error={fieldErrors.payee_name} hint={t("Who was paid (optional)")}>
            <Input id={`${formId}-payee_name`} name="payee_name" defaultValue={expense?.payee_name ?? ""} maxLength={120} autoComplete="off" />
          </Field>
          <Field label={t("Category")} htmlFor={`${formId}-category`} required error={fieldErrors.category}>
            {/* Pick one, or "Type another…" to add a new category. */}
            <SelectOrType
              id={`${formId}-category`}
              name="category"
              options={categories.map((c) => ({ value: c, label: isBuiltinCategory(c) ? t(categoryLabel(c)) : c }))}
              defaultValue={expense?.category ?? "security"}
              placeholder={t("— Choose a category —")}
              typePlaceholder={t("Type a new category, e.g. Internet")}
              maxLength={60}
              invalid={!!fieldErrors.category}
              required
            />
          </Field>
          <Field label={t("Remark")} htmlFor={`${formId}-title`} required error={fieldErrors.title} hint={t("e.g. Security guard salary, Cleaning staff, New water filter")}>
            <Input id={`${formId}-title`} name="title" defaultValue={expense?.title} maxLength={160} required />
          </Field>
          <Field label={t("Amount (USD)")} htmlFor={`${formId}-amount`} required error={fieldErrors.amount}>
            <Input id={`${formId}-amount`} name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" defaultValue={expense ? Number(expense.amount) : undefined} required />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("Date spent")} htmlFor={`${formId}-spent_on`} required error={fieldErrors.spent_on}>
              <DatePicker id={`${formId}-spent_on`} value={spentOn} onChange={setSpentOn} invalid={!!fieldErrors.spent_on} />
              <input type="hidden" name="spent_on" value={spentOn} />
            </Field>
            <Field label={t("For month")} htmlFor={`${formId}-for_month`} required error={fieldErrors.for_month} hint={t("The month this money is counted against")}>
              {/* Any month, past or future (e.g. next January). */}
              <MonthPicker value={forMonth} onChange={setForMonth} />
              <input type="hidden" id={`${formId}-for_month`} name="for_month" value={forMonth} />
            </Field>
          </div>
          <Field label={t("Note")} htmlFor={`${formId}-note`} error={fieldErrors.note}>
            <Textarea id={`${formId}-note`} name="note" rows={2} defaultValue={expense?.note ?? ""} maxLength={500} />
          </Field>
        </form>
      </Modal>
    </>
  );
}
