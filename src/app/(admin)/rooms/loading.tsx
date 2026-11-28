import { SkeletonCard, SkeletonHeader, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

// Room, People, Status, Created + actions.
export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader />
      <SkeletonCard>
        <SkeletonTable
          columns={[{ bone: "w-12" }, { kind: "badge" }, { bone: "w-24" }, { width: "12rem", right: true, buttons: ["w-16", "w-14"] }]}
        />
      </SkeletonCard>
    </SkeletonPage>
  );
}
