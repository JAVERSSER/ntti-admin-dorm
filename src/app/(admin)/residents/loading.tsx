import { SkeletonCard, SkeletonFilterBar, SkeletonHeader, SkeletonPage, SkeletonStats, SkeletonTable } from "@/components/ui/skeleton";

// Residents / Total due / Paid / Not paid boxes, then filters (month, payment, room, school,
// grade, list) and the residents table, whose rows have a second smaller line.
export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader buttons={3} />
      <SkeletonStats count={4} cols="grid-cols-2 lg:grid-cols-4" />
      <SkeletonCard>
        <SkeletonFilterBar selects={6} />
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
      </SkeletonCard>
    </SkeletonPage>
  );
}
