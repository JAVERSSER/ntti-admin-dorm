"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useAction } from "@/components/ui/use-action";
import { SelectOrType } from "@/components/ui/select-or-type";
import { categoryLabel, isBuiltinCategory } from "@/lib/expense-categories";
import { saveBill } from "./actions";
import type { RecurringExpense } from "@/lib/types";
import { useT } from "@/i18n/client";

/** Edit a monthly bill: what is filled in when it is recorded. Expenses already recorded do not change. */
export function BillFormButton({ bill, categories }: { bill: RecurringExpense; categories: string[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { run, pending, fieldErrors, setFieldErrors } = useAction(saveBill, { onSuccess: () => setOpen(false) });
  const formId = `bill-form-${bill.id}`;

  return (
    <>
      <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label={t("Edit {name}", { name: bill.title })} title={t("Edit")}>
        <Pencil className="h-3.5 w-3.5" />
      </Button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setFieldErrors({});
        }}
        title={t("Edit monthly bill")}
        description={t("Used from the next time it is recorded. Expenses already recorded keep their amounts.")}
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
            run(bill.id, new FormData(e.currentTarget));
          }}
        >
          <Field label={t("Name")} htmlFor={`${formId}-payee_name`} error={fieldErrors.payee_name} hint={t("Who is paid (optional)")}>
            <Input id={`${formId}-payee_name`} name="payee_name" defaultValue={bill.payee_name ?? ""} maxLength={120} autoComplete="off" />
          </Field>
          <Field label={t("Category")} htmlFor={`${formId}-category`} required error={fieldErrors.category}>
            <SelectOrType
              id={`${formId}-category`}
              name="category"
              options={categories.map((c) => ({ value: c, label: isBuiltinCategory(c) ? t(categoryLabel(c)) : c }))}
              defaultValue={bill.category}
              placeholder={t("— Choose a category —")}
              typePlaceholder={t("Type a new category, e.g. Internet")}
              maxLength={60}
              invalid={!!fieldErrors.category}
              required
            />
          </Field>
          <Field label={t("Remark")} htmlFor={`${formId}-title`} required error={fieldErrors.title}>
            <Input id={`${formId}-title`} name="title" defaultValue={bill.title} maxLength={160} required />
          </Field>
          <Field label={t("Amount (USD)")} htmlFor={`${formId}-amount`} required error={fieldErrors.amount}>
            <Input id={`${formId}-amount`} name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" defaultValue={Number(bill.amount)} required />
          </Field>
          <Field label={t("Note")} htmlFor={`${formId}-note`} error={fieldErrors.note}>
            <Textarea id={`${formId}-note`} name="note" rows={2} defaultValue={bill.note ?? ""} maxLength={500} />
          </Field>
        </form>
      </Modal>
    </>
  );
}
