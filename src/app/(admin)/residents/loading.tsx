import { Bone, SkeletonCard, SkeletonFilterBar, SkeletonPage, SkeletonStats, SkeletonTable } from "@/components/ui/skeleton";

// Same layout as the Residents page: header with Export not paid / Export PDF / Upload / Add resident,
// the Residents / Total due / Paid / Not paid boxes (one per row on phones), then the payment tabs,
// filters (Month, Room, School, More filters) and the residents list: cards on phones, the table from md up.
export default function Loading() {
  return (
    <SkeletonPage>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <Bone className="h-7 w-36 rounded-md sm:h-8" />
          <Bone className="h-4 w-80 max-w-[80vw] bg-slate-200/60" />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <div className="h-10 w-36 rounded-lg border border-slate-300 bg-surface" />
          <div className="h-10 w-32 rounded-lg border border-slate-300 bg-surface" />
          <div className="h-10 w-24 rounded-lg border border-slate-300 bg-surface" />
          <div className="h-10 w-36 rounded-lg bg-blue-200/70" />
        </div>
      </div>
      <SkeletonStats count={4} cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" />
      <SkeletonCard>
        {/* Same as the All / Paid / Pending / Not paid / Rejected / Moved out tabs. */}
        <div className="flex gap-1 overflow-x-auto border-b border-slate-100 px-4 pt-3">
          {["w-8", "w-9", "w-14", "w-16", "w-16", "w-20"].map((w, i) => (
            <div key={i} className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 ${i === 0 ? "border-blue-300" : "border-transparent"}`}>
              <div className="flex h-5 items-center"><Bone className={`h-3.5 ${w} ${i === 0 ? "bg-blue-200/70" : ""}`} /></div>
              <div className={`h-4 w-6 rounded-full ${i === 0 ? "bg-blue-100" : "bg-slate-100"}`} />
            </div>
          ))}
        </div>
        <SkeletonFilterBar selects={4} />

        {/* Phones: same lines as ResidentCard. */}
        <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 md:hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex flex-col overflow-hidden rounded-xl border border-t-4 border-slate-200 border-t-slate-300 bg-surface shadow-sm">
              <div className="flex items-start justify-between gap-3 p-4 pb-3">
                <div className="min-w-0 flex-1">
                  <div className="flex h-6 items-center"><Bone className="h-4 w-3/4" /></div>
                  <div className="flex h-4 items-center"><Bone className="h-3 w-1/2 bg-slate-100" /></div>
                  <div className="flex h-4 items-center"><Bone className="h-3 w-2/3 bg-slate-100" /></div>
                  <div className="flex h-4 items-center"><Bone className="h-3 w-1/2 bg-slate-100" /></div>
                </div>
                <div className="h-5 w-16 shrink-0 rounded-full bg-slate-100" />
              </div>
              <div className="mx-4 flex h-[60px] items-center justify-between rounded-lg bg-slate-100 px-3">
                <Bone className="h-3 w-24 bg-slate-200/70" />
                <Bone className="h-6 w-16 bg-slate-200/70" />
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 px-4 py-2">
                <Bone className="h-2.5 w-20 bg-slate-100" />
                <div className="flex gap-1">
                  <div className="h-8 w-8 rounded-lg bg-slate-100" />
                  <div className="h-8 w-8 rounded-lg bg-slate-100" />
                  <div className="h-8 w-8 rounded-lg bg-slate-100" />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block">
          <SkeletonTable
            columns={[
              { width: "5.5rem", bone: "w-10" },
              { kind: "two", bone: "w-3/4" },
              { kind: "two", bone: "w-2/3" },
              { width: "7rem", bone: "w-20" },
              { width: "8.5rem", bone: "w-20" },
              { width: "10rem", kind: "two", right: true, bone: "w-16" },
              { width: "8.5rem", right: true, buttons: ["w-8", "w-8", "w-8"] },
            ]}
          />
        </div>
      </SkeletonCard>
    </SkeletonPage>
  );
}
