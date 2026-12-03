"use client";

import { useRef, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useAction } from "@/components/ui/use-action";
import { saveRoom } from "./actions";
import type { Room } from "@/lib/types";
import { useT } from "@/i18n/client";

export interface RoomHeadChoice {
  id: string;
  full_name: string;
  phone?: string | null;
}

/**
 * `students` are the residents who can be picked as room head (those living in this room).
 * The head field is shown only when editing a room.
 */
export function RoomFormButton({ room, students = [] }: { room?: Room; students?: RoomHeadChoice[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { run, pending, fieldErrors, setFieldErrors } = useAction(saveRoom, { onSuccess: () => setOpen(false) });
  const formId = room ? `room-${room.id}` : "room-new";
  const phoneInput = useRef<HTMLInputElement>(null);
  // The room phone is the room head's phone, so start from the head's number when there is one.
  const headPhone = students.find((s) => s.id === room?.head_resident_id)?.phone;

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
            <Input ref={phoneInput} id={`${formId}-phone`} name="phone" type="tel" inputMode="tel" autoComplete="off" defaultValue={headPhone || room?.phone || ""} maxLength={30} invalid={!!fieldErrors.phone} />
          </Field>
          {room && (
            <Field
              label={t("Room head")}
              htmlFor={`${formId}-head`}
              error={fieldErrors.head_resident_id}
              hint={students.length === 0 ? t("No residents live in this room yet.") : t("Optional: the room phone is saved as their phone too")}
            >
              <Select
                id={`${formId}-head`}
                name="head_resident_id"
                defaultValue={room.head_resident_id ?? ""}
                disabled={students.length === 0}
                invalid={!!fieldErrors.head_resident_id}
                onChange={(e) => {
                  // Picking a new head: show their phone, so it is not overwritten by the old one.
                  const phone = students.find((s) => s.id === e.target.value)?.phone;
                  if (phone && phoneInput.current) phoneInput.current.value = phone;
                }}
              >
                <option value="">{t("No room head")}</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name}</option>
                ))}
              </Select>
            </Field>
          )}
        </form>
      </Modal>
    </>
  );
}
