import { Bone, SkeletonCard, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

// Same layout as the Expenses page: "< Overview" back link, header with Export Excel, then the card with search + Add, month + category
// filters and No., Name, Category, Remark, Amount, Action, with the month's total under Amount.
export default function Loading() {
  return (
    <SkeletonPage>
      {/* The "< Overview" back link above the title. */}
      <div className="mb-2 flex h-5 items-center"><Bone className="h-4 w-20" /></div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
        <div className="min-w-0">
          <div className="flex h-7 items-center sm:h-8"><Bone className="h-6 w-32 rounded-md sm:h-7" /></div>
          <div className="mt-1 flex h-5 items-center"><Bone className="h-4 w-80 max-w-[80vw] bg-slate-200/60" /></div>
        </div>
        {/* Export Excel (secondary button), in the same page-actions box as PageHeader. */}
        <div className="page-actions ml-auto flex flex-wrap items-center justify-end gap-2">
          <div className="h-10 w-32 rounded-lg border border-slate-300 bg-surface" />
        </div>
      </div>

      {/* Expense list */}
      <SkeletonCard>
        {/* Same as FilterBar: search with the Add button on the right, then month + category. */}
        <div className="space-y-3 border-b border-slate-100 p-3 sm:p-4">
          {/* Phones: the Add button on its own full-width row under the search (FilterBar actionsRow). */}
          <div className="flex items-center gap-2 max-sm:flex-wrap">
            <div className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 lg:max-w-md" />
            <div className="ml-auto flex shrink-0 items-center gap-2 max-sm:ml-0 max-sm:w-full">
              {/* Room FilterBar keeps for its loading spinner (not on phones). */}
              <div className="h-4 w-4 max-sm:hidden" />
              <div className="h-10 w-32 rounded-lg bg-blue-200/70 max-sm:flex-1" />
            </div>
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
          footerColumn={4}
        />
      </SkeletonCard>
    </SkeletonPage>
  );
}
