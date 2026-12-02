"use client";

import { Fragment, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "./cn";
import { useT } from "@/i18n/client";
import { MIN_WIDTH, tableMinWidth } from "./table-width";
import { PAGE_SIZE } from "./page-size";

export type SortValue = string | number | boolean | null | undefined;

export type SortColumn = {
  label: ReactNode;
  /** Leave out for columns that cannot be sorted, such as Actions. */
  sortable?: boolean;
  /** Classes for the header and the cells of this column (e.g. text-right). */
  className?: string;
  /** Classes for the cells only. */
  cellClassName?: string;
  /** With `fit`: starting width (CSS, e.g. "8rem"); columns without one share the rest. */
  width?: string;
  /** With `fit`: never cut this column's cells (e.g. Actions buttons). */
  noClip?: boolean;
  /** Show the row's place in the list (1, 2, 3…) instead of its cell, so the numbers stay in order after sorting. */
  rowNumber?: boolean;
  /** Phones: this column is the card's title (by default the first column). */
  title?: boolean;
};

export type SortRow = {
  key: string;
  /** One cell per column, already rendered. */
  cells: ReactNode[];
  /** One value per column, used for sorting; ignored for columns that are not sortable. */
  values: SortValue[];
};

// "A2" before "A10"; Khmer and Latin names sort the way people expect.
/** A totals line under the table: `label` on the left, `value` under the `footerColumn` column. */
export type FooterRow = {
  key: string;
  label: ReactNode;
  value: ReactNode;
  /** The grand total: bolder, with a line above it. */
  strong?: boolean;
};

const collator = new Intl.Collator(["km", "en"], { numeric: true, sensitivity: "base" });
const isEmpty = (v: SortValue) => v == null || v === "";

function compare(a: SortValue, b: SortValue): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(b) - Number(a); // true first
  return collator.compare(String(a), String(b));
}

/**
 * Shows the cell's full text as a tooltip, but only when part of it is cut off with "…".
 * `fallback` is the tooltip otherwise (e.g. "Sort" on a sortable header).
 */
function fullTextTooltip(e: ReactMouseEvent<HTMLElement>, fallback = "") {
  const cell = e.currentTarget;
  const cut = [cell, ...cell.querySelectorAll<HTMLElement>("*")].some((el) => el.scrollWidth > el.clientWidth + 1);
  const text = cut ? cell.innerText.trim() : fallback;
  if (cell.title !== text) cell.title = text;
}

/**
 * A table whose column headers sort the rows when clicked (ascending, descending,
 * then back to the original order) and whose columns can be resized by dragging the
 * edge of a header. The table always stays the width of its box: widening a column
 * takes the space from the column to its right. Double-click an edge to reset the widths.
 * Widths are not saved: reloading the page shows the default widths again.
 * By default (`fit`) the columns always fit the box: text too long for its column ends
 * in "…" and the full text shows on hover. Give button columns a `width` and `noClip`.
 *
 * Phones (under 640px): no table but one card per row, so nothing scrolls sideways.
 * The first column is the card's title, the others are label / value pairs two per line,
 * and a last column that is not sortable and has `noClip` (the Actions buttons) sits beside
 * the title (under it when there is no room).
 * Sorting is a "Sort" dropdown above the cards. Long lists show PAGE_SIZE cards, then "Show more".
 */
export function SortableTable({
  columns,
  rows,
  fit = true,
  pageSize,
  pageKey,
  cards = true,
  footer,
  footerColumn,
}: {
  columns: SortColumn[];
  rows: SortRow[];
  fit?: boolean;
  /** Table (sm and up): show this many rows, then "Show more". Leave out to show every row. Sorting still covers all rows. */
  pageSize?: number;
  /** With `pageSize`: when this changes (e.g. a new filter), the table goes back to the first rows. The sort is kept. */
  pageKey?: string;
  /** Phones: the built-in card list. Turn off when the page draws its own phone layout. */
  cards?: boolean;
  /** Totals lines under the rows (not sorted; they cover every row, also the ones behind "Show more"). */
  footer?: FooterRow[];
  /** With `footer`: the column the values sit under (e.g. Amount). */
  footerColumn?: number;
}) {
  const t = useT();
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  /** Column widths in percent after the user drags an edge; null = automatic widths. */
  const [widths, setWidths] = useState<number[] | null>(null);
  /** Phones: how many cards are shown. */
  const [limit, setLimit] = useState(PAGE_SIZE);
  /** Table: how many rows are shown (with `pageSize`). */
  const [tableLimit, setTableLimit] = useState(pageSize ?? Infinity);
  const [seenPageKey, setSeenPageKey] = useState(pageKey);
  if (pageKey !== seenPageKey) {
    setSeenPageKey(pageKey);
    setTableLimit(pageSize ?? Infinity);
  }
  const headRefs = useRef<(HTMLTableCellElement | null)[]>([]);
  const tableRef = useRef<HTMLTableElement | null>(null);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    return rows
      .map((r, i) => ({ r, i }))
      .sort((x, y) => {
        const a = x.r.values[sort.col];
        const b = y.r.values[sort.col];
        // Empty values stay at the bottom in both directions.
        if (isEmpty(a) || isEmpty(b)) return isEmpty(a) === isEmpty(b) ? x.i - y.i : isEmpty(a) ? 1 : -1;
        return compare(a, b) * sort.dir || x.i - y.i;
      })
      .map((x) => x.r);
  }, [rows, sort]);

  function toggle(col: number) {
    setSort((s) => (s?.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : null));
  }

  function startResize(col: number, e: ReactPointerEvent<HTMLSpanElement>) {
    e.preventDefault();
    e.stopPropagation();
    const total = tableRef.current?.getBoundingClientRect().width ?? 0;
    if (!total) return;
    // Work in percentages of the table, so the widths fit any screen size.
    const start =
      widths ??
      (() => {
        const px = headRefs.current.map((th) => th?.getBoundingClientRect().width ?? 0);
        const sum = px.reduce((a, b) => a + b, 0) || 1;
        return px.map((w) => (w / sum) * 100);
      })();
    const minPct = (MIN_WIDTH / total) * 100;
    const pair = start[col] + start[col + 1];
    const startX = e.clientX;
    const move = (ev: PointerEvent) => {
      const delta = ((ev.clientX - startX) / total) * 100;
      // Only this column and its right-hand neighbour change, so the total stays 100%.
      const left = Math.min(Math.max(start[col] + delta, minPct), pair - minPct);
      setWidths(start.map((w, i) => (i === col ? left : i === col + 1 ? pair - left : w)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function resetWidths() {
    setWidths(null);
  }

  const fixed = widths !== null;
  const fitted = fit || fixed;

  // Phone cards: which column is the title, the row number and the buttons.
  const last = columns.length - 1;
  const actionsCol = last >= 0 && !columns[last].sortable && columns[last].noClip ? last : -1;
  const numberCol = columns.findIndex((c) => c.rowNumber);
  const marked = columns.findIndex((c) => c.title);
  const titleCol = marked >= 0 ? marked : columns.findIndex((c, i) => !c.rowNumber && i !== actionsCol);
  const detailCols = columns.map((_, i) => i).filter((i) => i !== titleCol && i !== actionsCol && i !== numberCol);
  const sortChoices = columns.flatMap((c, i) => (c.sortable && typeof c.label === "string" ? [{ i, label: c.label }] : []));

  return (
    <>
    {/* Phones: one card per row. */}
    {cards && (
    <div className="sm:hidden">
      {sortChoices.length > 0 && rows.length > 1 && (
        <div className="flex items-center justify-end gap-2 border-b border-slate-100 px-4 py-2">
          <label className="flex min-w-0 items-center gap-2 text-xs text-slate-500">
            {t("Sort")}
            <select
              value={sort ? `${sort.col}:${sort.dir}` : ""}
              onChange={(e) => {
                const [col, dir] = e.target.value.split(":").map(Number);
                setSort(e.target.value ? { col, dir: dir === -1 ? -1 : 1 } : null);
              }}
              className="h-9 min-w-0 rounded-lg border border-slate-300 bg-surface px-2 text-slate-700"
            >
              <option value="">{t("Original order")}</option>
              {sortChoices.map(({ i, label }) => (
                <Fragment key={i}>
                  <option value={`${i}:1`}>{label} ↑</option>
                  <option value={`${i}:-1`}>{label} ↓</option>
                </Fragment>
              ))}
            </select>
          </label>
        </div>
      )}
      <ul className="divide-y divide-slate-100 bg-surface">
        {sorted.slice(0, limit).map((r, rowIndex) => (
          <li key={r.key} className="px-4 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="min-w-0 font-medium text-slate-900 [overflow-wrap:anywhere]">
                {numberCol >= 0 && <span className="mr-1.5 tabular-nums text-slate-400">{rowIndex + 1}.</span>}
                {titleCol >= 0 && r.cells[titleCol]}
              </div>
              {actionsCol >= 0 && <div className="-my-1 ml-auto flex justify-end">{r.cells[actionsCol]}</div>}
            </div>
            {detailCols.length > 0 && (
              <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1.5">
                {detailCols.map((i) => (
                  <div key={i} className="min-w-0">
                    <dt className="truncate text-[11px] text-slate-500">{columns[i].label}</dt>
                    <dd className="text-sm text-slate-700 [overflow-wrap:anywhere]">{r.cells[i]}</dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ul>
      {footer && footer.length > 0 && (
        <dl className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-sm">
          {footer.map((f) => (
            <div
              key={f.key}
              className={cn("flex items-baseline justify-between gap-3 py-1", f.strong ? "mt-1 border-t border-slate-200 pt-2 font-semibold text-slate-900" : "text-slate-600")}
            >
              <dt className="min-w-0 [overflow-wrap:anywhere]">{f.label}</dt>
              <dd className="shrink-0 tabular-nums">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {sorted.length > limit && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          <span>{t("Showing {from}–{to} of {total}", { from: 1, to: limit, total: sorted.length })}</span>
          <button
            type="button"
            onClick={() => setLimit((n) => n + PAGE_SIZE)}
            className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-surface px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {t("Show {n} more", { n: Math.min(PAGE_SIZE, sorted.length - limit) })}
          </button>
        </div>
      )}
    </div>
    )}

    <div className={cn("overflow-x-auto", cards ? "hidden sm:block" : "block")}>
      <table
        ref={tableRef}
        className={cn("divide-y divide-slate-200 text-sm", fitted ? "w-full table-fixed" : "min-w-full")}
        // On small screens the table may still scroll rather than squeeze columns below their minimum.
        style={fitted ? { minWidth: fit ? tableMinWidth(columns.map((c) => c.width)) : columns.length * MIN_WIDTH } : undefined}
      >
        {fixed ? (
          <colgroup>
            {widths.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}
          </colgroup>
        ) : (
          fit && (
            <colgroup>
              {columns.map((c, i) => <col key={i} style={c.width ? { width: c.width } : undefined} />)}
            </colgroup>
          )
        )}
        <thead className="bg-slate-50">
          <tr>
            {columns.map((c, i) => {
              const active = sort?.col === i;
              const Icon = !active ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
              const label = c.sortable ? (
                <button
                  type="button"
                  onClick={() => toggle(i)}
                  className={cn(
                    "inline-flex max-w-full items-center gap-1 uppercase tracking-wide hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-500",
                    active && "text-slate-900",
                  )}
                >
                  <span className="truncate">{c.label}</span>
                  <Icon className={cn("h-3.5 w-3.5 shrink-0", !active && "opacity-40")} aria-hidden />
                </button>
              ) : (
                <span className="truncate">{c.label}</span>
              );
              return (
                <th
                  key={i}
                  ref={(el) => {
                    headRefs.current[i] = el;
                  }}
                  scope="col"
                  aria-sort={c.sortable ? (active ? (sort.dir === 1 ? "ascending" : "descending") : "none") : undefined}
                  onMouseEnter={(e) => fullTextTooltip(e, c.sortable ? t("Sort") : "")}
                  className={cn(
                    "relative px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap",
                    fitted && "overflow-hidden",
                    c.className,
                  )}
                >
                  {label}
                  {i < columns.length - 1 && (
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      title={t("Drag to resize · double-click to reset")}
                      onPointerDown={(e) => startResize(i, e)}
                      onDoubleClick={resetWidths}
                      className="group absolute inset-y-0 right-0 z-10 flex w-2 cursor-col-resize touch-none justify-center"
                    >
                      <span className="my-2 w-px bg-slate-200 group-hover:w-0.5 group-hover:bg-blue-500" />
                    </span>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-surface">
          {sorted.slice(0, tableLimit).map((r, rowIndex) => (
            <tr key={r.key} className="hover:bg-slate-50/70">
              {r.cells.map((cell, i) => {
                const clip = fitted && !columns[i]?.noClip;
                return (
                  <td
                    key={i}
                    onMouseEnter={clip ? fullTextTooltip : undefined}
                    className={cn(
                      "px-4 py-3 text-slate-700 whitespace-nowrap",
                      // Each line inside the cell gets its own "…" too.
                      clip && "overflow-hidden text-ellipsis [&_div]:truncate",
                      columns[i]?.className,
                      columns[i]?.cellClassName,
                    )}
                  >
                    {columns[i]?.rowNumber ? rowIndex + 1 : cell}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        {footer && footer.length > 0 && footerColumn !== undefined && (
          <tfoot className="border-t-2 border-slate-200 bg-slate-50">
            {footer.map((f) => (
              <tr key={f.key} className={cn(f.strong ? "border-t border-slate-200 font-semibold text-slate-900" : "text-slate-600")}>
                {footerColumn > 0 && (
                  <td colSpan={footerColumn} className="truncate px-4 py-2.5 text-right">
                    {f.label}
                  </td>
                )}
                <td className={cn("px-4 py-2.5 whitespace-nowrap tabular-nums", columns[footerColumn]?.className)}>{f.value}</td>
                {footerColumn < columns.length - 1 && <td colSpan={columns.length - 1 - footerColumn} />}
              </tr>
            ))}
          </tfoot>
        )}
      </table>
      {sorted.length > tableLimit && pageSize && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          <span>{t("Showing {from}–{to} of {total}", { from: 1, to: tableLimit, total: sorted.length })}</span>
          <button
            type="button"
            onClick={() => setTableLimit((n) => n + pageSize)}
            className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-surface px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {t("Show {n} more", { n: Math.min(pageSize, sorted.length - tableLimit) })}
          </button>
        </div>
      )}
    </div>
    </>
  );
}
