import { Bone, SkeletonCard, SkeletonPage } from "@/components/ui/skeleton";

// Same layout as the Overview page: header with Export unpaid (PDF), Export pay status (Excel) and Refresh, the month select
// with "This month", the progress card (people paid + %, bar, Paid / Waiting review / Not paid boxes),
// the Rooms card with room cards, then the "Last n months" comparison list.
export default function Loading() {
  return (
    <SkeletonPage>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex h-7 items-center sm:h-8"><Bone className="h-6 w-32 rounded-md sm:h-7" /></div>
          <div className="mt-1 flex h-5 items-center"><Bone className="h-4 w-72 max-w-[80vw] bg-slate-200/60" /></div>
        </div>
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          <div className="h-10 w-36 rounded-lg border border-slate-300 bg-surface" />
          <div className="h-10 w-36 rounded-lg border border-slate-300 bg-surface" />
          <div className="h-10 w-24 rounded-lg border border-slate-300 bg-surface" />
        </div>
      </div>

      {/* Month select (w-56) and the "This month" pill. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="h-10 w-56 rounded-lg border border-slate-200 bg-slate-50" />
        <div className="h-6 w-20 rounded-full bg-blue-50" />
      </div>

      {/* Progress: "x of y people paid" + %, the bar, then the three boxes. */}
      <SkeletonCard className="mb-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex h-7 items-center"><Bone className="h-5 w-48" /></div>
          <div className="flex h-8 items-center"><Bone className="h-7 w-14" /></div>
        </div>
        <div className="mt-3 h-4 w-full rounded-full bg-slate-100" />
        <div className="mt-4 grid grid-cols-1 gap-2 sm:mt-5 sm:grid-cols-3 sm:gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-surface px-3 py-2.5 shadow-sm sm:p-4">
              <div className="h-8 w-8 shrink-0 rounded-lg bg-slate-100 sm:h-9 sm:w-9" />
              <div className="min-w-0 flex-1">
                <div className="flex h-4 items-center"><Bone className="h-3 w-16 bg-slate-200/60" /></div>
                <div className="flex h-[25px] items-center sm:h-[30px]"><Bone className="h-5 w-10 sm:h-6" /></div>
                <div className="flex h-4 items-center"><Bone className="h-3 w-24 bg-slate-100" /></div>
              </div>
              <div className="h-4 w-4 shrink-0 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      </SkeletonCard>

      {/* Rooms: title + "x of y rooms fully paid", then the room cards. */}
      <SkeletonCard className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex h-5 items-center"><Bone className="h-4 w-16" /></div>
          <div className="flex h-4 items-center"><Bone className="h-3 w-32 bg-slate-100" /></div>
        </div>
        <div className="grid grid-cols-2 gap-2 p-3 sm:gap-3 sm:p-4 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex flex-col rounded-xl border border-t-4 border-slate-200 border-t-slate-300 bg-surface p-3 shadow-sm sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-6 items-center"><Bone className="h-4 w-12" /></div>
                <div className="flex h-5 items-center"><Bone className="h-3.5 w-14 bg-slate-100" /></div>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100" />
              <div className="mt-2 space-y-1 sm:mt-3">
                <div className="flex h-4 items-center"><Bone className="h-3 w-24 bg-slate-100" /></div>
                <div className="flex h-4 items-center"><Bone className="h-3 w-3/4 bg-slate-100" /></div>
              </div>
            </div>
          ))}
        </div>
      </SkeletonCard>

      {/* Last n months: month, bar, %, "paid · amount". */}
      <SkeletonCard className="p-5">
        <div className="flex h-5 items-center"><Bone className="h-4 w-28" /></div>
        <ul className="mt-3 space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <li key={i} className="flex items-center gap-3 px-2 py-1.5">
              <div className="flex h-5 w-24 shrink-0 items-center"><Bone className="h-3.5 w-20" /></div>
              <div className="h-2.5 flex-1 rounded-full bg-slate-100" />
              <div className="flex w-12 shrink-0 justify-end"><Bone className="h-3.5 w-8" /></div>
              <div className="hidden w-40 shrink-0 justify-end sm:flex"><Bone className="h-3 w-28 bg-slate-100" /></div>
            </li>
          ))}
        </ul>
      </SkeletonCard>
    </SkeletonPage>
  );
}
