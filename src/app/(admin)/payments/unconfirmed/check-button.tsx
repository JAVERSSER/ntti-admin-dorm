"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/ui/use-action";
import { checkWithAba } from "./actions";
import { useT } from "@/i18n/client";

/** "Check with ABA" for one QR (row button) or many ("Check all"). */
export function CheckWithAbaButton({ tranIds, label, variant = "secondary" }: { tranIds: string[]; label?: string; variant?: "primary" | "secondary" }) {
  const t = useT();
  const { run, pending } = useAction(checkWithAba);
  return (
    <Button type="button" size="sm" variant={variant} loading={pending} disabled={!tranIds.length} onClick={() => run(tranIds)}>
      {!pending && <RefreshCw className="h-4 w-4" />} {label ?? t("Check with ABA")}
    </Button>
  );
}
