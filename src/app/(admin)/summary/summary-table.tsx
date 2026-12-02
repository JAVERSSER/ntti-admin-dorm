"use client";

import { useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { TBody } from "@/components/ui/table";
import { useT } from "@/i18n/client";
import { MIN_WIDTH } from "@/components/ui/table-width";

export type SummaryColumn = { label: string; className?: string };

/** Shows the cell's full text as a tooltip, only when part of it is cut off with "…". */
function fullTextTooltip(e: ReactMouseEvent<HTMLElement>) {
  const cell = e.currentTarget;
  const cut = [cell, ...cell.querySelectorAll<HTMLElement>("*")].some((el) => el.scrollWidth > el.clientWidth + 1);
  const text = cut ? cell.innerText.trim() : "";
  if (cell.title !== text) cell.title = text;
}
export type SummaryRow = { key: string; values: (string | number)[]; cells: ReactNode[]; className?: string; cellClassNames?: (string | undefined)[] };

/**
 * The Expenses monthly summary: click a header to sort (ascending, descending, then back to newest first),
 * like the expense list, and drag the edge of a header to resize a column (double-click it to reset). The header and the All months footer stay in view while the months scroll.
 * Each column starts as wide as its content (numbers never cut, header labels wrap), filling the box;
 * after a drag the widths are fixed and a number too long for its column ends in "…".
 * Phones (under 640px): one card per month instead (no sideways scrolling), with the
 * All months totals (`footerCells`, one per column) as the first card.
 */
export function SummaryTable({
  columns,
  rows,
  footer,
  footerCells,
  maxHeight,
}: {
  columns: SummaryColumn[];
  rows: SummaryRow[];
  footer: ReactNode;
  footerCells?: ReactNode[];
  /** Height limit (rows scroll inside); none = as tall as its rows. */
  maxHeight?: string;
}) {
  const t = useT();
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  /** Column widths in percent after the user drags an edge; null = sized to the content. Not saved. */
  const [widths, setWidths] = useState<number[] | null>(null);
  const headRefs = useRef<(HTMLTableCellElement | null)[]>([]);
  const tableRef = useRef<HTMLTableElement | null>(null);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    return rows
      .map((r, i) => ({ r, i }))
      .sort((x, y) => {
        const a = x.r.values[sort.col];
        const b = y.r.values[sort.col];
        const c = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
        return c * sort.dir || x.i - y.i;
      })
      .map((x) => x.r);
  }, [rows, sort]);

  const toggle = (col: number) => setSort((s) => (s?.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : null));

  // Same as the expense list: widening a column takes the space from the column to its right.
  function startResize(col: number, e: ReactPointerEvent<HTMLSpanElement>) {
    e.preventDefault();
    e.stopPropagation();
    const total = tableRef.current?.getBoundingClientRect().width ?? 0;
    if (!total) return;
    // The first drag starts from the widths the content gave the columns.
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

  const fixed = widths !== null;

  /** A phone card: the first cell as the title, the others as label / value pairs, two per line. */
  const phoneCard = (key: string, cells: ReactNode[], className?: string, cellClassNames?: (string | undefined)[]) => (
    <li key={key} className={cn("px-4 py-3", className)}>
      <div className="font-semibold text-slate-900">{cells[0]}</div>
      <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {cells.slice(1).map((cell, j) => (
          <div key={j} className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wide text-slate-500">{columns[j + 1]?.label}</dt>
            <dd className={cn("text-sm text-slate-700 [overflow-wrap:anywhere]", cellClassNames?.[j + 1])}>{cell}</dd>
          </div>
        ))}
      </dl>
    </li>
  );

  return (
    <>
    <div className={cn("overflow-auto sm:hidden", maxHeight)}>
      <ul className="divide-y divide-slate-100">
        {footerCells && phoneCard("all", footerCells, "bg-slate-50")}
        {rows.map((r) => phoneCard(r.key, r.cells, r.className, r.cellClassNames))}
      </ul>
    </div>
    <div className={cn("hidden overflow-auto sm:block", maxHeight)}>
      <table
        ref={tableRef}
        className={cn("w-full divide-y divide-slate-200 text-sm", fixed && "table-fixed")}
        style={fixed ? { minWidth: columns.length * MIN_WIDTH } : undefined}
      >
        {fixed && (
          <colgroup>
            {widths.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}
          </colgroup>
        )}
        <thead className="sticky top-0 z-10 bg-slate-50">
          <tr>
            {columns.map((c, i) => {
              const active = sort?.col === i;
              return (
                // Own <th>, not the shared Th: that one forces one line (whitespace-nowrap), and cn() does not
                // drop conflicting classes, so a long label spilled under the next column.
                <th
                  key={i}
                  scope="col"
                  ref={(el) => {
                    headRefs.current[i] = el;
                  }}
                  className={cn(
                    "relative overflow-hidden px-3 py-3 align-bottom text-xs font-semibold uppercase tracking-wide text-slate-500",
                    // Only one text-align class: with two, which wins depends on the CSS order, not on this list.
                    c.className?.includes("text-right") ? c.className : cn("text-left", c.className),
                  )}
                  aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                >
                  <button
                    type="button"
                    onClick={() => toggle(i)}
                    title={t("Sort")}
                    className={cn(
                      "inline-flex max-w-full text-left uppercase tracking-wide hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-500",
                      active && "text-slate-900",
                    )}
                  >
                    {/* Wraps onto more lines rather than hiding. The browser finds Khmer word breaks itself. */}
                    <span className="min-w-0 whitespace-normal">{c.label}</span>
                  </button>
                  {i < columns.length - 1 && (
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      title={t("Drag to resize · double-click to reset")}
                      onPointerDown={(e) => startResize(i, e)}
                      onDoubleClick={() => setWidths(null)}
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
        <TBody>
          {sorted.map((r) => (
            <tr key={r.key} className={cn("hover:bg-slate-50/70", r.className)}>
              {r.cells.map((cell, i) => (
                // Own <td> (px-3, a little tighter than the shared Td) so all eight columns fit; the footer matches.
                <td
                  key={i}
                  onMouseEnter={fullTextTooltip}
                  className={cn(
                    "whitespace-nowrap px-3 py-3 text-slate-700",
                    fixed && "overflow-hidden text-ellipsis [&_span]:truncate",
                    columns[i]?.className,
                    r.cellClassNames?.[i],
                  )}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </TBody>
        {footer}
      </table>
    </div>
    </>
  );
}
