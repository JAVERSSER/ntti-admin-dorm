"use client";

import { useState, type ReactNode } from "react";
import { Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useT } from "@/i18n/client";

/** "Monthly bills" button beside Add expense: opens the bills of the month (`children`) in a pop-up. */
export function MonthlyBillsButton({
  title,
  description,
  unpaid,
  actions,
  children,
}: {
  title: string;
  description: string;
  /** Bills not yet recorded for the month: shown on the button. */
  unpaid: number;
  /** Footer buttons, e.g. Record all unpaid. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Repeat className="h-4 w-4" aria-hidden />
        {t("Monthly bills")}
        {unpaid > 0 && (
          <span className="rounded-full bg-orange-500 px-1.5 text-xs font-semibold tabular-nums text-white" title={t("{n} not recorded yet", { n: unpaid })}>
            {unpaid}
          </span>
        )}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={description}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>{t("Close")}</Button>
            {actions}
          </>
        }
      >
        {children}
      </Modal>
    </>
  );
}
