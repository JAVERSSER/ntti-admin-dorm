"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn } from "./cn";
import { formatDate, MONTHS } from "@/lib/format";
import { useT } from "@/i18n/client";

/** Narrowest the calendar gets (px); wider when the field is wider. */
const POP_MIN = 272;
const GAP = 6;
const EDGE = 8;
type Pos = { top: number; left: number; width: number };

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/** YYYY-MM moved by `n` months. */
function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Days of YYYY-MM as YYYY-MM-DD, with nulls before the 1st so weeks start on Monday. */
function monthCells(ym: string): (string | null)[] {
  const [y, m] = ym.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [
    ...Array<null>(lead).fill(null),
    ...Array.from(
      { length: days },
      (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`,
    ),
  ];
}

/** Today in Phnom Penh as YYYY-MM-DD. */
function todayLocal(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Phnom_Penh",
  }).format(new Date());
}

/**
 * Our date field: a button showing the date ("03 Nov 2026") that opens a small calendar
 * under it, styled like the rest of the admin (no browser date picker). Days outside
 * min–max cannot be picked; ‹ › stop at the months of min and max. Closes on a pick,
 * a click outside, or Escape. Value and onChange use YYYY-MM-DD.
 * The calendar is drawn into <body> with fixed positioning, so a Modal's scrolling body
 * cannot cut it off; it opens above the field when there is no room below.
 */
export function DatePicker({
  id,
  value,
  onChange,
  min,
  max,
  disabled,
  invalid,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState((value || min || todayLocal()).slice(0, 7));
  // "days" = the month's days; "months" = choose a month and year (tap the title).
  const [mode, setMode] = useState<"days" | "months">("days");
  const box = useRef<HTMLDivElement>(null);
  const today = todayLocal();

  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Pos | null>(null);

  /** Place the calendar under the field (or above it), inside the visible part of the screen. */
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
    const width = Math.min(Math.max(r.width, POP_MIN), viewW - EDGE * 2);
    const h = p.offsetHeight;
    const below = viewTop + viewH - r.bottom - GAP - EDGE;
    const above = r.top - viewTop - GAP - EDGE;
    const up = below < h && above > below;
    const top = Math.max(viewTop + EDGE, up ? r.top - GAP - h : r.bottom + GAP);
    const left = Math.min(Math.max(r.left, viewLeft + EDGE), viewLeft + viewW - EDGE - width);
    setPos((prev) => (prev && prev.top === top && prev.left === left && prev.width === width ? prev : { top, left, width }));
  }, []);

  // Place it before the browser paints, and again when the calendar changes height.
  useLayoutEffect(() => {
    if (open) place();
  }, [open, place, mode, view]);

  useEffect(() => {
    if (!open) return;
    const inside = (n: Node) => !!(box.current?.contains(n) || pop.current?.contains(n));
    const onDown = (e: PointerEvent) => !inside(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Esc") return;
      // Close only the calendar, not the Modal it is in.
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

  const ok = (d: string) => (!min || d >= min) && (!max || d <= max);
  const [y, m] = view.split("-").map(Number);
  // A month can be shown if any of its days can be picked.
  const monthOk = (ym: string) =>
    (!min || ym >= min.slice(0, 7)) && (!max || ym <= max.slice(0, 7));
  const canPrev =
    mode === "days"
      ? monthOk(addMonths(view, -1))
      : !min || y - 1 >= Number(min.slice(0, 4));
  const canNext =
    mode === "days"
      ? monthOk(addMonths(view, 1))
      : !max || y + 1 <= Number(max.slice(0, 4));
  /** ‹ › move a month in the days view and a year in the months view. */
  const step = (dir: 1 | -1) =>
    setView((v) => addMonths(v, mode === "days" ? dir : 12 * dir));

  return (
    <div ref={box} className="relative w-full min-w-0">
      <button
        ref={trigger}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setView((value || min || today).slice(0, 7));
          setMode("days");
          setOpen((o) => !o);
        }}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-lg border bg-surface px-3 text-left text-sm font-medium text-slate-900 transition",
          "hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500",
          open
            ? "border-blue-500 ring-2 ring-blue-500/30"
            : invalid
              ? "border-red-400"
              : "border-slate-300",
        )}
      >
        <span className={value ? "" : "text-slate-400"}>
          {value ? t.date(formatDate(value)) : t("Pick a date")}
        </span>
        <CalendarDays className="size-4 shrink-0 text-slate-500" aria-hidden />
      </button>

      {open && createPortal(
        <div
          ref={pop}
          role="dialog"
          aria-label={t("Pick a date")}
          className="fixed z-[70] rounded-lg border border-slate-200 bg-surface p-2.5 text-left text-sm font-normal shadow-lg ring-1 ring-black/5"
          style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { top: 0, left: 0, width: POP_MIN, visibility: "hidden" }}
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={!canPrev}
              aria-label={t(
                mode === "days" ? "Previous month" : "Previous year",
              )}
              className="flex size-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronLeft className="size-4" />
            </button>
            {/* Tap the title to choose the month and year; tap again to go back to the days. */}
            <button
              type="button"
              onClick={() =>
                setMode((md) => (md === "days" ? "months" : "days"))
              }
              aria-expanded={mode === "months"}
              className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-sm font-semibold text-slate-800 hover:bg-slate-100"
            >
              {mode === "days" ? t.date(`${MONTHS[m - 1]} ${y}`) : t.digits(y)}
              <ChevronDown
                className={cn(
                  "size-3.5 text-slate-500 transition",
                  mode === "months" && "rotate-180",
                )}
                aria-hidden
              />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={!canNext}
              aria-label={t(mode === "days" ? "Next month" : "Next year")}
              className="flex size-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          {mode === "months" ? (
            <div className="grid grid-cols-3 gap-1">
              {MONTHS.map((name, i) => {
                const ym = `${y}-${String(i + 1).padStart(2, "0")}`;
                const allowed = monthOk(ym);
                const current = ym === (value || "").slice(0, 7);
                return (
                  <button
                    key={ym}
                    type="button"
                    disabled={!allowed}
                    onClick={() => {
                      setView(ym);
                      setMode("days");
                    }}
                    className={cn(
                      "h-9 truncate rounded-md px-1 text-sm transition",
                      current
                        ? "bg-blue-600 font-semibold text-white shadow-sm"
                        : allowed
                          ? "text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-600/15 dark:hover:text-blue-400"
                          : "cursor-not-allowed text-slate-300",
                      !current &&
                        ym === view &&
                        "ring-1 ring-inset ring-blue-600/50",
                    )}
                  >
                    {t.date(name.slice(0, 3))}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
              {WEEKDAYS.map((w) => (
                <span key={w} className="py-1 font-medium text-slate-400">
                  {t(w)}
                </span>
              ))}
              {monthCells(view).map((d, i) => {
                if (!d) return <span key={`e${i}`} />;
                const allowed = ok(d);
                const selected = d === value;
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={!allowed}
                    onClick={() => {
                      onChange(d);
                      setOpen(false);
                    }}
                    aria-pressed={selected}
                    aria-label={t.date(formatDate(d))}
                    className={cn(
                      "flex h-8 items-center justify-center rounded-md text-sm tabular-nums transition",
                      selected
                        ? "bg-blue-600 font-semibold text-white shadow-sm"
                        : allowed
                          ? "text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:hover:text-blue-400 dark:hover:bg-blue-600/15"
                          : "cursor-not-allowed text-slate-300",
                      !selected &&
                        d === today &&
                        "ring-1 ring-inset ring-blue-600/50",
                    )}
                  >
                    {t.digits(Number(d.slice(8)))}
                  </button>
                );
              })}
            </div>
          )}
          {(min || max) && (
            <p className="mt-2 border-t border-slate-100 pt-2 text-center text-[11px] text-slate-500">
              {t("From {first} to {last}.", {
                first: min ? t.date(formatDate(min)) : "…",
                last: max ? t.date(formatDate(max)) : "…",
              })}
            </p>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
