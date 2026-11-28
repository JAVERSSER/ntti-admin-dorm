"use client";

import { useState } from "react";
import { FileSpreadsheet, Pencil, UserPlus } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useAction } from "@/components/ui/use-action";
import { createAdmin, updateAdmin, updateMonthlyFee } from "./actions";
import type { Admin } from "@/lib/types";
import { useT } from "@/i18n/client";

export function MonthlyFeeForm({ fee }: { fee: number | null }) {
  const t = useT();
  const { run, pending, fieldErrors } = useAction(updateMonthlyFee);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(new FormData(e.currentTarget));
      }}
    >
      <Field label={t("Monthly fee (USD)")} htmlFor="fee" error={fieldErrors.fee} hint={t("Each resident's QR asks for exactly this amount.")}>
        <Input id="fee" name="fee" type="number" inputMode="decimal" min="0.01" step="0.01" defaultValue={fee ?? ""} placeholder={t("e.g. 45.00")} required />
      </Field>
      <Button type="submit" loading={pending}>{t("Save fee")}</Button>
    </form>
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
          <Field label={t("Password")} htmlFor="na-pw" required error={fieldErrors.password}>
            <Input id="na-pw" name="password" type="text" autoComplete="off" required />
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
            <Input id={`${formId}-pw`} name="password" type="text" autoComplete="off" />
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
      <Select aria-label={t("Month")} value={month} onChange={(e) => setMonth(e.target.value)} className="w-44 font-medium">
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
