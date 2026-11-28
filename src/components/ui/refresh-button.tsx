"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "./button";
import { cn } from "./cn";
import { useT } from "@/i18n/client";

/** Re-fetches the current page's server data (e.g. to see newly submitted payments). */
export function RefreshButton({ label }: { label?: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button variant="secondary" size="sm" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
      <RefreshCw className={cn("h-4 w-4", pending && "animate-spin")} />
      {pending ? t("Refreshing…") : (label ?? t("Refresh"))}
    </Button>
  );
}
