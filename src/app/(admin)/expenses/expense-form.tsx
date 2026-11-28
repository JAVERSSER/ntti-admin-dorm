"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useAction } from "@/components/ui/use-action";
import { EXPENSE_CATEGORIES } from "@/lib/validation";
import { saveExpense } from "./actions";
import type { DormExpense } from "@/lib/types";
import { useT } from "@/i18n/client";

export function ExpenseFormButton({
  expense,
  months,
  defaultMonth,
  today,
}: {
  expense?: DormExpense;
  months: { value: string; label: string }[];
  /** YYYY-MM preselected for a new expense. */
  defaultMonth: string;
  /** YYYY-MM-DD in dormitory time. */
  today: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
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
          <Field label={t("Category")} htmlFor={`${formId}-category`} required error={fieldErrors.category}>
            <Select id={`${formId}-category`} name="category" defaultValue={expense?.category ?? "security"} required>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{t(c.label)}</option>
              ))}
            </Select>
          </Field>
          <Field label={t("What was it for?")} htmlFor={`${formId}-title`} required error={fieldErrors.title} hint={t("e.g. Security guard salary, Cleaning staff, New water filter")}>
            <Input id={`${formId}-title`} name="title" defaultValue={expense?.title} maxLength={160} required />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("Amount (USD)")} htmlFor={`${formId}-amount`} required error={fieldErrors.amount}>
              <Input id={`${formId}-amount`} name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" defaultValue={expense ? Number(expense.amount) : undefined} required />
            </Field>
            <Field label={t("Date spent")} htmlFor={`${formId}-spent_on`} required error={fieldErrors.spent_on}>
              <Input id={`${formId}-spent_on`} name="spent_on" type="date" defaultValue={expense?.spent_on ?? today} required />
            </Field>
          </div>
          <Field label={t("For month")} htmlFor={`${formId}-for_month`} required error={fieldErrors.for_month} hint={t("The month this money is counted against")}>
            <Select id={`${formId}-for_month`} name="for_month" defaultValue={expense?.for_month.slice(0, 7) ?? defaultMonth} required>
              {months.map((m) => (
                <option key={m.value} value={m.value}>{t.date(m.label)}</option>
              ))}
            </Select>
          </Field>
          <Field label={t("Note")} htmlFor={`${formId}-note`} error={fieldErrors.note}>
            <Textarea id={`${formId}-note`} name="note" rows={2} defaultValue={expense?.note ?? ""} maxLength={500} />
          </Field>
        </form>
      </Modal>
    </>
  );
}
