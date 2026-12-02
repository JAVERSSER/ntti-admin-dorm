import { Bone, SkeletonCard, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

// Same layout as the Expenses page: "< Overview" back link, header with Export Excel, the Monthly summary card
// (8 columns, about 6 months tall, All months footer), then the card with search + Add, month + category
// filters and No., Name, Category, Remark, Amount, Action.
const SUMMARY_COLUMNS = 8;
const SUMMARY_ROWS = 6;

export default function Loading() {
  return (
    <SkeletonPage>
      {/* The "< Overview" back link above the title. */}
      <div className="mb-2 flex h-5 items-center"><Bone className="h-4 w-20" /></div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex h-7 items-center sm:h-8"><Bone className="h-6 w-32 rounded-md sm:h-7" /></div>
          <div className="mt-1 flex h-5 items-center"><Bone className="h-4 w-80 max-w-[80vw] bg-slate-200/60" /></div>
        </div>
        {/* Export Excel (secondary button). */}
        <div className="ml-auto h-10 w-32 rounded-lg border border-slate-300 bg-surface" />
      </div>

      {/* Monthly summary */}
      <SkeletonCard className="mb-6">
        <div className="space-y-1.5 px-4 pt-4">
          <div className="flex h-5 items-center"><Bone className="h-4 w-36" /></div>
          <div className="flex h-4 items-center"><Bone className="h-3 w-96 max-w-full bg-slate-200/60" /></div>
        </div>
        <div className="mt-3 overflow-x-auto">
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
              {Array.from({ length: SUMMARY_ROWS }).map((_, r) => (
                <tr key={r}>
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

      {/* Expense list */}
      <SkeletonCard>
        {/* Same as FilterBar: search with the Add button on the right, then month + category. */}
        <div className="space-y-3 border-b border-slate-100 p-4">
          <div className="flex items-center gap-2">
            <div className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 lg:max-w-md" />
            <div className="ml-auto h-10 w-32 shrink-0 rounded-lg bg-blue-200/70" />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
            <div className="h-10 rounded-lg border border-slate-200 bg-slate-50" />
            <div className="h-10 rounded-lg border border-slate-200 bg-slate-50" />
          </div>
        </div>
        <SkeletonTable
          columns={[
            { width: "4rem", bone: "w-6" },
            { width: "20%", bone: "w-3/4" },
            { width: "17%", kind: "badge", bone: "w-20" },
            { kind: "two", bone: "w-3/4" },
            { width: "13%", right: true, bone: "w-16" },
            { width: "10rem", right: true, buttons: ["w-14", "w-16"] },
          ]}
        />
      </SkeletonCard>
    </SkeletonPage>
  );
}
