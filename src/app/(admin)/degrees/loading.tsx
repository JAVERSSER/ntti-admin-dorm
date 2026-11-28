import { SkeletonCard, SkeletonHeader, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

// Order, Degree, Status + actions.
export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader />
      <SkeletonCard>
        <SkeletonTable
          columns={[{ width: "8rem", bone: "w-20" }, { bone: "w-28" }, { kind: "badge" }, { width: "12rem", right: true, buttons: ["w-16", "w-14"] }]}
        />
      </SkeletonCard>
    </SkeletonPage>
  );
}
