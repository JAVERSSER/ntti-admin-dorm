"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useAction } from "@/components/ui/use-action";
import { saveRoom } from "./actions";
import type { Room } from "@/lib/types";
import { useT } from "@/i18n/client";

export function RoomFormButton({ room }: { room?: Room }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { run, pending, fieldErrors, setFieldErrors } = useAction(saveRoom, { onSuccess: () => setOpen(false) });
  const formId = room ? `room-${room.id}` : "room-new";

  return (
    <>
      {room ? (
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          <Pencil className="h-3.5 w-3.5" /> {t("Edit")}
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> {t("Add room")}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setFieldErrors({});
        }}
        title={room ? t("Edit room {name}", { name: room.name }) : t("Add room")}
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
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(room?.id ?? null, new FormData(e.currentTarget));
          }}
        >
          <Field label={t("Room name")} htmlFor={`${formId}-name`} required error={fieldErrors.name} hint={t("e.g. A101")}>
            <Input id={`${formId}-name`} name="name" defaultValue={room?.name} maxLength={40} required autoFocus />
          </Field>
          <Field label={t("Phone")} htmlFor={`${formId}-phone`} error={fieldErrors.phone} hint={t("Optional, e.g. 012 345 678")}>
            <Input id={`${formId}-phone`} name="phone" type="tel" inputMode="tel" autoComplete="off" defaultValue={room?.phone ?? ""} maxLength={30} invalid={!!fieldErrors.phone} />
          </Field>
        </form>
      </Modal>
    </>
  );
}
