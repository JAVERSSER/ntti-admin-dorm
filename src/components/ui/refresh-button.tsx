"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button, type ButtonProps } from "./button";
import { cn } from "./cn";
import { useT } from "@/i18n/client";

/**
 * Re-fetches the current page's server data (e.g. to see newly submitted payments).
 * Normal size by default, the same height as the other page-header buttons.
 */
export function RefreshButton({ label, size = "md", className }: { label?: string; size?: ButtonProps["size"]; className?: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button variant="secondary" size={size} className={className} disabled={pending} onClick={() => startTransition(() => router.refresh())}>
      <RefreshCw className={cn("h-4 w-4", pending && "animate-spin")} />
      {pending ? t("Refreshing…") : (label ?? t("Refresh"))}
    </Button>
  );
}
