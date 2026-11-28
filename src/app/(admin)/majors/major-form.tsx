"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useAction } from "@/components/ui/use-action";
import { saveMajor } from "./actions";
import type { Major } from "@/lib/types";
import { useT } from "@/i18n/client";

export function MajorFormButton({ major }: { major?: Major }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { run, pending, fieldErrors, setFieldErrors } = useAction(saveMajor, { onSuccess: () => setOpen(false) });
  const formId = major ? `major-${major.id}` : "major-new";

  return (
    <>
      {major ? (
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          <Pencil className="h-3.5 w-3.5" /> {t("Edit")}
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> {t("Add major")}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setFieldErrors({});
        }}
        title={major ? t("Edit major {name}", { name: major.name }) : t("Add major")}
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
            run(major?.id ?? null, new FormData(e.currentTarget));
          }}
        >
          <Field label={t("Major name")} htmlFor={`${formId}-name`} required error={fieldErrors.name} hint={t("e.g. Information Technology")}>
            <Input id={`${formId}-name`} name="name" defaultValue={major?.name} maxLength={160} required autoFocus />
          </Field>
        </form>
      </Modal>
    </>
  );
}
