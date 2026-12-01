"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MonthPicker } from "@/components/ui/month-picker";

/**
 * Month filter for a page's ?month=: a MonthPicker (year view, all 12 months).
 * Any month from `min` to `max` (YYYY-MM) can be picked; without them, from the oldest
 * to the newest of `options`.
 * "all" = every month (with `withAll`).
 */
export function MonthSelect({
  value,
  options,
  withAll = true,
  min,
  max,
}: {
  value: string;
  options: { value: string; label: string }[];
  withAll?: boolean;
  min?: string;
  max?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const values = options.map((o) => o.value);

  return (
    <MonthPicker
      value={value}
      min={min ?? values.at(-1)}
      max={max ?? values[0]}
      withAll={withAll}
      onChange={(v) => {
        const sp = new URLSearchParams(params.toString());
        sp.set("month", v);
        sp.delete("page");
        startTransition(() => router.replace(`${pathname}?${sp}`, { scroll: false }));
      }}
    />
  );
}
