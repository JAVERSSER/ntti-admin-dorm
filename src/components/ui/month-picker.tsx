"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "./cn";
import { MONTHS } from "@/lib/format";
import { useT } from "@/i18n/client";

const POP_WIDTH = 256;
const GAP = 6;
const EDGE = 8;
type Pos = { top: number; left: number; width: number };

/**
 * Month field in the style of DatePicker: a button showing the month ("December 2026")
 * that opens a year view with all 12 months. ‹ › change the year. Months outside min–max
 * (YYYY-MM) cannot be picked. With `withAll`, an "All months" button picks "all". Closes on a pick, a click outside, or Escape.
 * The year view is drawn into <body> with fixed positioning, so a Modal's scrolling body
 * cannot cut it off; it opens above the field when there is no room below.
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
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Pos | null>(null);

  /** Place the year view under the field (or above it), inside the visible part of the screen. */
  const place = useCallback(() => {
    const tr = trigger.current;
    const p = pop.current;
    if (!tr || !p) return;
    const r = tr.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewTop = vv ? vv.offsetTop : 0;
    const viewLeft = vv ? vv.offsetLeft : 0;
    const viewH = vv ? vv.height : window.innerHeight;
    const viewW = vv ? vv.width : document.documentElement.clientWidth || window.innerWidth;
    const width = Math.min(POP_WIDTH, viewW - EDGE * 2);
    const h = p.offsetHeight;
    const below = viewTop + viewH - r.bottom - GAP - EDGE;
    const above = r.top - viewTop - GAP - EDGE;
    const up = below < h && above > below;
    const top = Math.max(viewTop + EDGE, up ? r.top - GAP - h : r.bottom + GAP);
    const left = Math.min(Math.max(r.left, viewLeft + EDGE), viewLeft + viewW - EDGE - width);
    setPos((prev) => (prev && prev.top === top && prev.left === left && prev.width === width ? prev : { top, left, width }));
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place, withAll]);

  useEffect(() => {
    if (!open) return;
    const inside = (n: Node) => !!(box.current?.contains(n) || pop.current?.contains(n));
    const onDown = (e: PointerEvent) => !inside(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Esc") return;
      // Close only the year view, not the Modal it is in.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && pop.current?.contains(e.target)) return;
      place();
    };
    const vv = window.visualViewport;
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", onScroll, true);
    vv?.addEventListener("resize", place);
    vv?.addEventListener("scroll", place);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", onScroll, true);
      vv?.removeEventListener("resize", place);
      vv?.removeEventListener("scroll", place);
    };
  }, [open, place]);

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
        ref={trigger}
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

      {open && createPortal(
        <div
          ref={pop}
          role="dialog"
          aria-label={t("Pick a month")}
          className="fixed z-[70] rounded-lg border border-slate-200 bg-surface p-2.5 text-left text-sm font-normal shadow-lg ring-1 ring-black/5"
          style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { top: 0, left: 0, width: POP_WIDTH, visibility: "hidden" }}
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
            <span className="text-sm font-semibold tabular-nums text-slate-800">{t.digits(year)}</span>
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
        </div>,
        document.body,
      )}
    </div>
  );
}
