"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "./cn";
import { MONTHS } from "@/lib/format";
import { useT } from "@/i18n/client";

/**
 * Month field in the style of DatePicker: a button showing the month ("December 2026")
 * that opens a year view with all 12 months. ‹ › change the year. Months outside min–max
 * (YYYY-MM) cannot be picked. With `withAll`, an "All months" button picks "all". Closes on a pick, a click outside, or Escape.
 */
export function MonthPicker({
  value,
  onChange,
  min,
  max,
  withAll = false,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  withAll?: boolean;
  disabled?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const startYear = () => Number((value !== "all" && value ? value : max ?? new Date().toISOString()).slice(0, 4));
  const [year, setYear] = useState(startYear);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const ok = (ym: string) => (!min || ym >= min) && (!max || ym <= max);
  const canPrev = !min || year - 1 >= Number(min.slice(0, 4));
  const canNext = !max || year + 1 <= Number(max.slice(0, 4));
  const pick = (v: string) => {
    setOpen(false);
    if (v !== value) onChange(v);
  };
  const label = value === "all" ? t("All months") : /^\d{4}-\d{2}$/.test(value) ? t.date(`${MONTHS[Number(value.slice(5)) - 1]} ${value.slice(0, 4)}`) : t("Pick a month");

  return (
    <div ref={box} className="relative w-full min-w-0">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("Month")}
        onClick={() => {
          setYear(startYear());
          setOpen((o) => !o);
        }}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-lg border bg-surface px-3 text-left text-sm font-medium text-slate-900 transition",
          "hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500",
          open ? "border-blue-500 ring-2 ring-blue-500/30" : "border-slate-300",
        )}
      >
        <span className="truncate">{label}</span>
        <CalendarRange className="size-4 shrink-0 text-slate-500" aria-hidden />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("Pick a month")}
          className="absolute left-0 z-40 mt-1.5 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-surface p-2.5 shadow-lg ring-1 ring-black/5"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setYear((y) => y - 1)}
              disabled={!canPrev}
              aria-label={t("Previous year")}
              className="flex size-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="text-sm font-semibold tabular-nums text-slate-800">{year}</span>
            <button
              type="button"
              onClick={() => setYear((y) => y + 1)}
              disabled={!canNext}
              aria-label={t("Next year")}
              className="flex size-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {MONTHS.map((name, i) => {
              const ym = `${year}-${String(i + 1).padStart(2, "0")}`;
              const allowed = ok(ym);
              const selected = ym === value;
              return (
                <button
                  key={ym}
                  type="button"
                  disabled={!allowed}
                  aria-pressed={selected}
                  aria-label={t.date(`${name} ${year}`)}
                  onClick={() => pick(ym)}
                  className={cn(
                    "h-10 truncate rounded-md px-1 text-sm transition",
                    selected
                      ? "bg-blue-600 font-semibold text-white shadow-sm"
                      : allowed
                        ? "text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-600/15 dark:hover:text-blue-400"
                        : "cursor-not-allowed text-slate-300",
                  )}
                >
                  {t.date(name.slice(0, 3))}
                </button>
              );
            })}
          </div>

          {withAll && (
            <div className="mt-2 border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => pick("all")}
                aria-pressed={value === "all"}
                className={cn(
                  "h-9 w-full rounded-md text-sm font-semibold transition",
                  value === "all" ? "bg-blue-600 text-white shadow-sm" : "text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-600/15",
                )}
              >
                {t("All months")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
