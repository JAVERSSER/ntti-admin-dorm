import { SkeletonCard, SkeletonFilterBar, SkeletonHeader, SkeletonPage, SkeletonStats, SkeletonTable } from "@/components/ui/skeleton";

// Collected / Spent / Balance boxes, then month + category filters and Date, Category, Expense, Amount + actions.
export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader />
      <SkeletonStats count={3} cols="grid-cols-1 sm:grid-cols-3" />
      <SkeletonCard>
        <SkeletonFilterBar selects={2} />
        <SkeletonTable
          columns={[
            { width: "8rem", bone: "w-20" },
            { width: "11rem", kind: "badge", bone: "w-20" },
            { kind: "two", bone: "w-3/4" },
            { width: "8rem", right: true, bone: "w-16" },
            { width: "11rem", right: true, buttons: ["w-16", "w-16"] },
          ]}
        />
      </SkeletonCard>
    </SkeletonPage>
  );
}
