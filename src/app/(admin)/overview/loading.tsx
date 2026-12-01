import { Bone, SkeletonCard, SkeletonHeader, SkeletonPage } from "@/components/ui/skeleton";

// Same layout as the Overview page: header, month tabs, the progress card with 3 boxes, then room cards.
export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader />
      <div className="mb-4 h-10 w-80 max-w-full rounded-xl border border-slate-200 bg-surface" />
      <SkeletonCard className="mb-4 p-5">
        <Bone className="h-6 w-56" />
        <Bone className="mt-3 h-4 w-full rounded-full" />
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-[5.5rem] rounded-xl bg-slate-100" />
          ))}
        </div>
      </SkeletonCard>
      <SkeletonCard>
        <div className="border-b border-slate-100 px-5 py-4"><Bone className="h-4 w-20" /></div>
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl border border-t-4 border-slate-200 bg-surface" />
          ))}
        </div>
      </SkeletonCard>
    </SkeletonPage>
  );
}
