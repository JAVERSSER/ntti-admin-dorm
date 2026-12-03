"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea, WrapInput } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SelectOrType, type Choice } from "@/components/ui/select-or-type";
import { useAction } from "@/components/ui/use-action";
import { saveResident } from "./actions";
import type { DormResident } from "@/lib/types";
import { useT } from "@/i18n/client";

/** Lists offered on the form, from the Rooms, Degrees, Majors, Grades and Schools pages (active entries only). */
export interface ResidentFormOptions {
  rooms: string[];
  degrees: string[];
  majors: string[];
  grades: string[];
  schools: Choice[];
}

export function ResidentFormButton({ resident, options }: { resident?: DormResident; options: ResidentFormOptions }) {
  const { rooms, degrees, majors, grades, schools } = options;
  const t = useT();
  const [open, setOpen] = useState(false);
  const { run, pending, fieldErrors, setFieldErrors } = useAction(saveResident, { onSuccess: () => setOpen(false) });
  const formId = resident ? `resident-${resident.id}` : "resident-new";
  const pickHint = t("Pick one, or choose “Type another…”");

  return (
    <>
      {resident ? (
        <Button
          size="icon"
          variant="ghost"
          onClick={() => setOpen(true)}
          aria-label={t("Edit {name}", { name: resident.full_name })}
          title={t("Edit")}
        >
          <Pencil className="h-4 w-4" />
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> {t("Add resident")}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setFieldErrors({});
        }}
        title={resident ? t("Edit {name}", { name: resident.full_name }) : t("Add resident")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
            <Button type="submit" form={formId} loading={pending}>{t("Save")}</Button>
          </>
        }
      >
        <form
          id={formId}
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(resident?.id ?? null, new FormData(e.currentTarget));
          }}
        >
          <Field label={t("Full name")} htmlFor={`${formId}-name`} required error={fieldErrors.full_name} hint={t("Same spelling the resident types on the payment form")}>
            <WrapInput id={`${formId}-name`} name="full_name" defaultValue={resident?.full_name} maxLength={120} required autoFocus />
          </Field>
          <Field label={t("Phone")} htmlFor={`${formId}-phone`} error={fieldErrors.phone} hint={t("Optional, e.g. 012 345 678")}>
            <Input id={`${formId}-phone`} name="phone" type="tel" inputMode="tel" autoComplete="off" defaultValue={resident?.phone ?? ""} maxLength={30} invalid={!!fieldErrors.phone} />
          </Field>
          <Field label={t("Room")} htmlFor={`${formId}-room`} required error={fieldErrors.room} hint={pickHint}>
            <SelectOrType id={`${formId}-room`} name="room" options={rooms} defaultValue={resident?.room ?? ""} maxLength={40} placeholder={t("— Choose a room —")} typePlaceholder={t("Type a room")} invalid={!!fieldErrors.room} required />
          </Field>
          <Field label={t("Degree")} htmlFor={`${formId}-degree`} error={fieldErrors.degree} hint={pickHint}>
            <SelectOrType id={`${formId}-degree`} name="degree" options={degrees} defaultValue={resident?.degree ?? ""} maxLength={80} typePlaceholder={t("Type a degree")} invalid={!!fieldErrors.degree} />
          </Field>
          <Field label={t("Major")} htmlFor={`${formId}-major`} error={fieldErrors.major} hint={pickHint}>
            <SelectOrType id={`${formId}-major`} name="major" options={majors} defaultValue={resident?.major ?? ""} maxLength={160} typePlaceholder={t("e.g. Information Technology")} invalid={!!fieldErrors.major} />
          </Field>
          <Field label={t("Grade")} htmlFor={`${formId}-grade`} error={fieldErrors.grade} hint={pickHint}>
            <SelectOrType id={`${formId}-grade`} name="grade" options={grades} defaultValue={resident?.grade ?? ""} maxLength={40} typePlaceholder={t("Type a grade")} invalid={!!fieldErrors.grade} />
          </Field>
          <Field label={t("School")} htmlFor={`${formId}-school`} error={fieldErrors.institution} hint={pickHint}>
            <SelectOrType id={`${formId}-school`} name="institution" options={schools} defaultValue={resident?.institution ?? ""} maxLength={160} typePlaceholder={t("Type a school")} invalid={!!fieldErrors.institution} />
          </Field>
          <Field label={t("Note")} htmlFor={`${formId}-note`} error={fieldErrors.note}>
            <Textarea id={`${formId}-note`} name="note" defaultValue={resident?.note ?? ""} maxLength={500} rows={2} />
          </Field>
        </form>
      </Modal>
    </>
  );
}
