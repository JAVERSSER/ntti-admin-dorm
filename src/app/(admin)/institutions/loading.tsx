import { SkeletonCard, SkeletonFilterBar, SkeletonHeader, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

// Search + status filter, then Code, Name, Status + actions.
export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader />
      <SkeletonCard>
        <SkeletonFilterBar selects={1} />
        <SkeletonTable
          columns={[{ width: "7rem", bone: "w-14" }, { bone: "w-3/4" }, { width: "10rem", bone: "w-8" }, { width: "7rem", kind: "badge" }, { width: "16rem", right: true, buttons: ["w-16", "w-24"] }]}
        />
      </SkeletonCard>
    </SkeletonPage>
  );
}
