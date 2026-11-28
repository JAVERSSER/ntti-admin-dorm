"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useAction } from "@/components/ui/use-action";
import { saveDegree } from "./actions";
import type { Degree } from "@/lib/types";
import { useT } from "@/i18n/client";

export function DegreeFormButton({ degree }: { degree?: Degree }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { run, pending, fieldErrors, setFieldErrors } = useAction(saveDegree, { onSuccess: () => setOpen(false) });
  const formId = degree ? `degree-${degree.id}` : "degree-new";

  return (
    <>
      {degree ? (
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          <Pencil className="h-3.5 w-3.5" /> {t("Edit")}
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> {t("Add degree")}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setFieldErrors({});
        }}
        title={degree ? t("Edit degree {name}", { name: degree.name }) : t("Add degree")}
        size="sm"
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
            run(degree?.id ?? null, new FormData(e.currentTarget));
          }}
        >
          <Field label={t("Degree name")} htmlFor={`${formId}-name`} required error={fieldErrors.name} hint={t("e.g. Bachelor's degree")}>
            <Input id={`${formId}-name`} name="name" defaultValue={degree?.name} maxLength={80} required autoFocus />
          </Field>
        </form>
      </Modal>
    </>
  );
}
