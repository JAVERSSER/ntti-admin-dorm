"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MonthPicker } from "@/components/ui/month-picker";
import { startNavigation } from "@/components/ui/slow-reload";

/**
 * Month filter for a page's ?month=: a MonthPicker (year view, all 12 months).
 * Any month can be picked (past or future); pass `min` / `max` (YYYY-MM) to limit it.
 * "all" = every month (with `withAll`).
 */
export function MonthSelect({
  value,
  withAll = true,
  min,
  max,
}: {
  value: string;
  withAll?: boolean;
  min?: string;
  max?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();

  return (
    <MonthPicker
      value={value}
      min={min}
      max={max}
      withAll={withAll}
      onChange={(v) => {
        const sp = new URLSearchParams(params.toString());
        sp.set("month", v);
        sp.delete("page");
        const url = `${pathname}?${sp}`;
        startNavigation(url);
        startTransition(() => router.replace(url, { scroll: false }));
      }}
    />
  );
}
