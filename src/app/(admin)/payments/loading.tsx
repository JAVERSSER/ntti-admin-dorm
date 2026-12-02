import { Bone, SkeletonCard, SkeletonFilterBar, SkeletonPage, SkeletonPager, SkeletonStats } from "@/components/ui/skeleton";

// Same layout as the Payments page: header with Record cash / Unconfirmed QRs / Refresh, the card with
// search + month + room filters, the Approved / Waiting review / Rejected boxes, then the 24-screenshot grid.
export default function Loading() {
  return (
    <SkeletonPage>
      {/* The "< Overview" back link above the title. */}
      <div className="mb-2 flex h-5 items-center"><Bone className="h-4 w-20" /></div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
        <div className="min-w-0">
          <div className="flex h-7 items-center sm:h-8"><Bone className="h-6 w-32 rounded-md sm:h-7" /></div>
          <div className="mt-1 flex h-5 items-center"><Bone className="h-4 w-96 max-w-[80vw] bg-slate-200/60" /></div>
        </div>
        <div className="page-actions ml-auto flex flex-wrap items-center justify-end gap-2">
          <div className="h-10 w-32 rounded-lg border border-slate-300 bg-surface" />
          <div className="h-10 w-36 rounded-lg border border-slate-300 bg-surface" />
          <div className="h-10 w-24 rounded-lg border border-slate-300 bg-surface" />
        </div>
      </div>
      {/* Filters sit in their own card above the boxes, like PaymentsBoard. */}
      <SkeletonCard className="mb-4 sm:mb-6">
        <SkeletonFilterBar selects={2} last />
      </SkeletonCard>
      <SkeletonStats count={3} cols="grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3" className="mb-4 sm:mb-6" />
      <SkeletonCard>
        <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 sm:gap-4 sm:p-4 lg:grid-cols-4 xl:grid-cols-6">
          {Array.from({ length: 24 }).map((_, i) => (
            <div key={i} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-sm">
              <div className="relative aspect-[3/4] w-full bg-slate-100">
                <div className="absolute left-2 top-2 h-5 w-16 rounded-full bg-slate-200" />
              </div>
              {/* Same lines as SubmissionCard: name, room · grade, school, "For month", submitted time. */}
              <div className="space-y-0.5 p-3">
                <div className="flex h-6 items-center"><Bone className="h-4 w-3/4" /></div>
                <div className="flex h-4 items-center"><Bone className="h-3 w-1/2 bg-slate-100" /></div>
                <div className="flex h-4 items-center"><Bone className="h-3 w-2/3 bg-slate-100" /></div>
                <div className="flex h-5 items-end"><Bone className="mb-0.5 h-3 w-1/2 bg-blue-100" /></div>
                <div className="flex h-5 items-end"><Bone className="mb-0.5 h-2.5 w-2/3 bg-slate-100" /></div>
              </div>
            </div>
          ))}
        </div>
        <SkeletonPager />
      </SkeletonCard>
    </SkeletonPage>
  );
}
