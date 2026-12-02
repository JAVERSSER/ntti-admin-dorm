import { Bone, SkeletonCard, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

// Same layout as the Unconfirmed QRs page: "< Payments" back link, header (two-line description,
// Check all with ABA), then the card with Needs check / All expired tabs and the QR table.
// Without this file the page would show the Payments placeholder (stat boxes and screenshot grid).
export default function Loading() {
  return (
    <SkeletonPage>
      <div className="mb-2 flex h-5 items-center"><Bone className="h-4 w-20" /></div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex h-7 items-center sm:h-8"><Bone className="h-6 w-40 rounded-md sm:h-7" /></div>
          <div className="mt-1 flex h-5 items-center"><Bone className="h-4 w-full max-w-2xl bg-slate-200/60" /></div>
          <div className="flex h-5 items-center"><Bone className="h-4 w-1/2 max-w-md bg-slate-200/60" /></div>
        </div>
        <div className="ml-auto h-10 w-40 rounded-lg bg-blue-200/70" />
      </div>
      <SkeletonCard>
        <div className="flex gap-1 border-b border-slate-100 px-4 pt-3">
          <div className="-mb-px flex h-9 items-center gap-1.5 border-b-2 border-blue-600 px-3">
            <Bone className="h-3.5 w-20 bg-blue-200/70" />
            <div className="h-4 w-6 rounded-full bg-slate-100" />
          </div>
          <div className="flex h-9 items-center gap-1.5 px-3">
            <Bone className="h-3.5 w-20" />
            <div className="h-4 w-6 rounded-full bg-slate-100" />
          </div>
        </div>
        <SkeletonTable
          rows={8}
          columns={[
            { width: "10.5rem", bone: "w-28" },
            { kind: "two", bone: "w-3/4" },
            { width: "6rem", bone: "w-10" },
            { width: "9rem", bone: "w-20" },
            { width: "7rem", right: true, bone: "w-14" },
            { width: "12rem", kind: "badge-note", bone: "w-24" },
            { width: "10rem", right: true, buttons: ["w-32"] },
          ]}
        />
      </SkeletonCard>
    </SkeletonPage>
  );
}
