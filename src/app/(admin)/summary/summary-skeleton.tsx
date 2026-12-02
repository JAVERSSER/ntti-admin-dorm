import { Bone, SkeletonCard } from "@/components/ui/skeleton";
import { cn } from "@/components/ui/cn";

// The Monthly summary while it loads: the year tabs, then the table (8 columns, one row per month, total footer).
// Used by loading.tsx and while the summary streams in on the Monthly summary page.
// Phones get cards like SummaryTable's: the total card first, then one card per month.
const SUMMARY_COLUMNS = 8;

/**
 * How many rows the year will likely have: months are newest first, one per month with data,
 * so this year usually has January up to the payment month (`payMonth`, "YYYY-MM"), an older year 12,
 * and All years one row per year.
 */
export function summaryRowCount(year: string, payMonth: string): number {
  if (year === "all") return 2;
  if (year === payMonth.slice(0, 4)) return Number(payMonth.slice(5, 7)) || 6;
  return 12;
}

export function SummarySkeleton({
  rows = 6,
  highlightFirst = false,
}: {
  /** Month (or year) rows: see summaryRowCount. */
  rows?: number;
  /** The first row is this month: blue like the real "This month" row. */
  highlightFirst?: boolean;
}) {
  return (
    <div className="skeleton" aria-busy="true">
      {/* Year tabs (this year and a few before it, then All years). */}
      <div className="mb-4 flex gap-1 shadow-[inset_0_-1px_0_rgb(226_232_240)]">
        {["w-10", "w-10", "w-10", "w-16"].map((w, i) => (
          <div key={i} className="flex h-[38px] items-center px-4"><Bone className={`h-4 ${w}`} /></div>
        ))}
      </div>
      <SkeletonCard>
        {/* Phones: the total card (grey), then one card per month: title, then 7 label / value pairs, two per line. */}
        <ul className="divide-y divide-slate-100 sm:hidden">
          {Array.from({ length: rows + 1 }).map((_, r) => (
            <li key={r} className={cn("px-4 py-3", r === 0 ? "bg-slate-50" : r === 1 && highlightFirst && "bg-blue-50/60")}>
              <div className="flex h-6 items-center"><Bone className={cn("h-4", r === 0 ? "w-24" : "w-32")} /></div>
              <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1.5">
                {Array.from({ length: SUMMARY_COLUMNS - 1 }).map((_, j) => (
                  <div key={j}>
                    <div className="flex h-4 items-center"><Bone className="h-2.5 w-16 bg-slate-100" /></div>
                    <div className="flex h-5 items-center"><Bone className="h-3.5 w-14 bg-slate-100" /></div>
                    {/* Total due has a small "n × $fee" line under the amount (month cards only). */}
                    {j === 0 && r > 0 && <div className="flex h-4 items-center"><Bone className="h-3 w-16 bg-slate-100/70" /></div>}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                {Array.from({ length: SUMMARY_COLUMNS }).map((_, i) => (
                  <th key={i} scope="col" className="px-3 py-3">
                    <div className={`flex h-4 items-center ${i > 0 ? "justify-end" : ""}`}>
                      <Bone className="h-3 w-14 bg-slate-200" />
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-surface">
              {Array.from({ length: rows }).map((_, r) => (
                <tr key={r} className={cn(r === 0 && highlightFirst && "bg-blue-50/60")}>
                  {Array.from({ length: SUMMARY_COLUMNS }).map((_, i) => (
                    <td key={i} className="px-3 py-3">
                      {/* Total due has a small "n × $fee" line under the amount. */}
                      <div className={`flex h-9 flex-col justify-center gap-1.5 ${i > 0 ? "items-end" : "items-start"}`}>
                        <Bone className={`h-4 ${i === 0 ? "w-24 bg-slate-200" : "w-14 bg-slate-100"}`} />
                        {i === 1 && <Bone className="h-3 w-16 bg-slate-100/70" />}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50">
              <tr>
                {Array.from({ length: SUMMARY_COLUMNS }).map((_, i) => (
                  <td key={i} className="px-3 py-3">
                    <div className={`flex h-5 items-center ${i > 0 ? "justify-end" : ""}`}>
                      <Bone className={`h-4 ${i === 0 ? "w-20" : "w-14"} bg-slate-200`} />
                    </div>
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </SkeletonCard>
    </div>
  );
}
