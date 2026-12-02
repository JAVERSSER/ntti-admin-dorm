// Grey placeholder pieces shown while a page loads (see each page's loading.tsx).
// They use the same sizes, borders and spacing as the real PageHeader, StatCard,
// FilterBar, Table and Card, so the page does not jump when the data arrives.
import type { ReactNode } from "react";
import { tableMinWidth } from "./table-width";
import { ReloadIfStuck } from "./slow-reload";
import { cn } from "./cn";
import { PAGE_SIZE } from "./page-size";

export function Bone({ className }: { className?: string }) {
  return <div className={cn("rounded bg-slate-200/80", className)} />;
}

export function SkeletonPage({ children }: { children: ReactNode }) {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading">
      {children}
      {/* Still loading after a few seconds: load the page again. */}
      <ReloadIfStuck />
    </div>
  );
}

/** Same layout as PageHeader: title + description on the left, buttons on the right. */
export function SkeletonHeader({ buttons = 1 }: { buttons?: number }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 space-y-2">
        <Bone className="h-7 w-36 rounded-md sm:h-8" />
        <Bone className="h-4 w-80 max-w-[80vw] bg-slate-200/60" />
      </div>
      {buttons > 0 && (
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: buttons }).map((_, i) => (
            <div
              key={i}
              className={cn(
                "h-10 rounded-lg",
                i === buttons - 1 ? "w-28 bg-blue-200/70" : "w-24 border border-slate-200 bg-surface",
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Same as StatCard: label, big number, icon box on the right.
 * `cols` and `className` replace the defaults (cn() does not merge Tailwind classes),
 * so pass the same grid columns and bottom margin as the real page.
 */
export function SkeletonStats({ count, cols = "grid-cols-2", className = "mb-6" }: { count: number; cols?: string; className?: string }) {
  return (
    <div className={cn("grid gap-3", cols, className)}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border border-slate-200 bg-surface p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            {/* Line boxes match StatCard's text lines (label, 2xl value, hint), so the height is the same. */}
            <div className="min-w-0 flex-1">
              <div className="flex h-4 items-center"><Bone className="h-3 w-16 bg-slate-200/60" /></div>
              <div className="mt-1.5 flex h-8 items-center"><Bone className="h-7 w-20" /></div>
              <div className="mt-1 flex h-4 items-center"><Bone className="h-3 w-28 bg-slate-200/50" /></div>
            </div>
            <div className="h-9 w-9 rounded-lg bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-xl border border-slate-200 bg-surface shadow-sm", className)}>{children}</div>;
}

/** Same as FilterBar: search box on top, filter dropdowns in a grid below. */
export function SkeletonFilterBar({ selects = 0, last = false }: { selects?: number; last?: boolean }) {
  return (
    <div className={cn("space-y-3 p-3 sm:p-4", !last && "border-b border-slate-100")}>
      <div className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 lg:max-w-md" />
      {selects > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
          {Array.from({ length: selects }).map((_, i) => (
            <div key={i} className="h-10 rounded-lg border border-slate-200 bg-slate-50" />
          ))}
        </div>
      )}
    </div>
  );
}

/** One column of SkeletonTable: same `width` as the page's SortableTable column. */
export type SkeletonColumn = {
  /** CSS width, copied from the real column (e.g. "8rem"); columns without one share the rest. */
  width?: string;
  /** Width of the grey bar inside the cell; use % classes (w-3/4) so it always fits the column. */
  bone?: string;
  /**
   * What the cell holds: one text line, two lines (name + small note), a status badge,
   * a badge with a small date line under it, or a small button.
   */
  kind?: "text" | "two" | "badge" | "badge-note" | "button";
  /** Right-aligned column (amounts, Actions). */
  right?: boolean;
  /** For the Actions column: the width of each small button. */
  buttons?: string[];
};

/**
 * Same as SortableTable: a fixed-layout table as wide as its box, with the same column widths,
 * padding and row heights (py-3 + 32px buttons = 56px rows; 60px when cells have two lines).
 * Every grey bar sits inside its own column, so nothing sticks out of the card.
 */
export function SkeletonTable({
  columns,
  rows = PAGE_SIZE,
  footerColumn,
}: {
  columns: SkeletonColumn[];
  rows?: number;
  /** Same as SortableTable's footerColumn: one totals line under the table, its value under this column. */
  footerColumn?: number;
}) {
  // Phones: cards like SortableTable's (title, label / value lines, buttons at the bottom).
  const details = columns.slice(1).filter((c) => !c.buttons);
  const buttons = columns.some((c) => c.buttons);
  return (
    <>
    <ul className="divide-y divide-slate-100 bg-surface sm:hidden">
      {Array.from({ length: Math.min(rows, 8) }).map((_, r) => (
        <li key={r} className="px-4 py-2.5">
          <div className="flex h-8 items-center justify-between gap-3">
            <Bone className="h-4 w-1/3" />
            {buttons && <Bone className="h-8 w-24 rounded-lg bg-slate-100" />}
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1.5">
            {details.map((_, i) => (
              <div key={i}>
                <div className="flex h-4 items-center"><Bone className="h-2.5 w-14 bg-slate-100" /></div>
                <div className="flex h-5 items-center"><Bone className="h-3 w-20 bg-slate-100" /></div>
              </div>
            ))}
          </div>
        </li>
      ))}
    </ul>
    {/* Phones: the totals line as SortableTable draws it under the cards. */}
    {footerColumn !== undefined && (
      <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 sm:hidden">
        <div className="mt-1 flex h-5 items-center justify-between gap-3 border-t border-slate-200 pt-2 pb-1 box-content">
          <Bone className="h-3.5 w-32" />
          <Bone className="h-3.5 w-16" />
        </div>
      </div>
    )}
    <div className="hidden overflow-x-auto sm:block">
      <table className="w-full table-fixed divide-y divide-slate-200 text-sm" style={{ minWidth: tableMinWidth(columns.map((c) => c.width)) }}>
        <colgroup>
          {columns.map((c, i) => (
            <col key={i} style={c.width ? { width: c.width } : undefined} />
          ))}
        </colgroup>
        <thead className="bg-slate-50">
          <tr>
            {columns.map((c, i) => (
              <th key={i} scope="col" className="px-4 py-3">
                <div className={cn("flex h-4 items-center", c.right && "justify-end")}>
                  <Bone className={cn("h-3 bg-slate-200", c.buttons ? "w-14" : "w-1/2 max-w-24")} />
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-surface">
          {Array.from({ length: rows }).map((_, r) => (
            <tr key={r}>
              {columns.map((c, i) => (
                <td key={i} className="overflow-hidden px-4 py-3 align-middle">
                  <SkeletonCell column={c} first={i === 0} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footerColumn !== undefined && (
          <tfoot className="border-t-2 border-slate-200 bg-slate-50">
            <tr className="border-t border-slate-200">
              {footerColumn > 0 && (
                <td colSpan={footerColumn} className="px-4 py-2.5">
                  <div className="flex h-5 items-center justify-end"><Bone className="h-3.5 w-36" /></div>
                </td>
              )}
              <td className="px-4 py-2.5">
                <div className={cn("flex h-5 items-center", columns[footerColumn]?.right && "justify-end")}><Bone className="h-3.5 w-16" /></div>
              </td>
              {footerColumn < columns.length - 1 && <td colSpan={columns.length - 1 - footerColumn} />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
    </>
  );
}

function SkeletonCell({ column: c, first }: { column: SkeletonColumn; first: boolean }) {
  const bone = c.bone ?? "w-2/3";
  const align = c.right ? "justify-end" : "";
  if (c.buttons) {
    return (
      <div className="flex h-8 justify-end gap-1">
        {c.buttons.map((w, i) => (
          <div key={i} className={cn("h-8 shrink-0 rounded-lg bg-slate-100", w)} />
        ))}
      </div>
    );
  }
  if (c.kind === "button") return <div className={cn("h-8 rounded-lg bg-slate-100", bone)} />;
  if (c.kind === "badge") {
    return (
      <div className={cn("flex h-5 items-center", align)}>
        <div className={cn("h-5 max-w-full rounded-full bg-slate-100", c.bone ?? "w-14")} />
      </div>
    );
  }
  if (c.kind === "badge-note") {
    // Same height as a badge with a small date line under it (39px, so 64px rows).
    return (
      <div className="flex h-[39px] flex-col justify-center gap-2">
        <div className={cn("h-5 max-w-full rounded-full bg-slate-100", c.bone ?? "w-14")} />
        <Bone className="h-3 w-3/4 max-w-full bg-slate-100/70" />
      </div>
    );
  }
  if (c.kind === "two") {
    return (
      <div className={cn("flex h-9 flex-col justify-center gap-1.5", c.right ? "items-end" : "items-start")}>
        <Bone className={cn("h-4 max-w-full bg-slate-100", bone)} />
        <Bone className={cn("h-3 max-w-full bg-slate-100/70", c.right ? "w-1/2" : "w-1/2 max-w-32")} />
      </div>
    );
  }
  return (
    <div className={cn("flex h-5 items-center", align)}>
      <Bone className={cn("h-4 max-w-full", bone, first ? "bg-slate-200" : "bg-slate-100")} />
    </div>
  );
}

/** Same as the Payments footer: "Showing x–y of z" and Previous / Next. */
export function SkeletonPager() {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
      <Bone className="h-3 w-32 bg-slate-100" />
      <div className="flex items-center gap-2">
        <div className="h-8 w-20 rounded-lg border border-slate-200" />
        <Bone className="h-3 w-14 bg-slate-100" />
        <div className="h-8 w-16 rounded-lg border border-slate-200" />
      </div>
    </div>
  );
}
