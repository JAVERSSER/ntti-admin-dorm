import { Bone, SkeletonPage } from "@/components/ui/skeleton";
import { SummarySkeleton, summaryRowCount } from "./summary-skeleton";
import { closedDaysToday } from "@/lib/format";

// Same layout as the Monthly summary page: title and description with Export Excel on the right, then the summary table
// (8 columns, one row per month of this year so far, year total footer).
export default function Loading() {
  // No database here: today's calendar month stands in for the payment month (they differ only during extra days).
  const month = closedDaysToday().slice(0, 7);
  return (
    <SkeletonPage>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
        <div className="min-w-0">
          <div className="flex h-7 items-center sm:h-8"><Bone className="h-6 w-44 rounded-md sm:h-7" /></div>
          <div className="mt-1 flex h-5 items-center"><Bone className="h-4 w-[32rem] max-w-[80vw] bg-slate-200/60" /></div>
        </div>
        {/* Export Excel (secondary button), in the same page-actions box as PageHeader. */}
        <div className="page-actions ml-auto flex flex-wrap items-center justify-end gap-2">
          <div className="h-10 w-32 rounded-lg border border-slate-300 bg-surface" />
        </div>
      </div>
      <SummarySkeleton rows={summaryRowCount(month.slice(0, 4), month)} highlightFirst />
    </SkeletonPage>
  );
}
