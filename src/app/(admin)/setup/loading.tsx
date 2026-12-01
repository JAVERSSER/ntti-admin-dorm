import { SkeletonCard, SkeletonHeader, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

// Header, tab bar, then a simple list table (Name, Status + actions).
export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader buttons={0} />
      <div className="mb-4 h-10 border-b border-slate-200" />
      <SkeletonCard>
        <SkeletonTable columns={[{ bone: "w-24" }, { kind: "badge" }, { width: "12rem", right: true, buttons: ["w-16", "w-14"] }]} />
      </SkeletonCard>
    </SkeletonPage>
  );
}
