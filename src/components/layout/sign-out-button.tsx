"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { signOut } from "@/app/login/actions";
import { useT } from "@/i18n/client";

/** Log-out icon that asks "Are you sure?" first. */
export function SignOutButton() {
  const [open, setOpen] = useState(false);
  const t = useT();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        aria-label={t("Log out")}
        title={t("Log out")}
      >
        <LogOut className="h-4 w-4" />
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="sm"
        title={t("Log out?")}
        description={t("You will need to sign in again to use the admin.")}
        footer={
          <form action={signOut} className="flex w-full justify-end gap-2">
            <CancelButton onClick={() => setOpen(false)} />
            <ConfirmButton />
          </form>
        }
      />
    </>
  );
}

function CancelButton({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  const t = useT();
  return (
    <Button type="button" variant="secondary" onClick={onClick} disabled={pending}>
      {t("Cancel")}
    </Button>
  );
}

function ConfirmButton() {
  const { pending } = useFormStatus();
  const t = useT();
  return (
    <Button type="submit" variant="danger" loading={pending}>
      {!pending && <LogOut className="h-4 w-4" />}
      {t(pending ? "Logging out…" : "Log out")}
    </Button>
  );
}
