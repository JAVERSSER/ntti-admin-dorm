// Fallback for any admin page without its own loading.tsx: header + a card with a table.
import { SkeletonCard, SkeletonHeader, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader />
      <SkeletonCard>
        <SkeletonTable columns={[{ bone: "w-20" }, { bone: "w-3/4" }, { kind: "badge" }, { bone: "w-24" }, { width: "12rem", right: true, buttons: ["w-16", "w-14"] }]} />
      </SkeletonCard>
    </SkeletonPage>
  );
}
