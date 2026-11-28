import { Bone, SkeletonCard, SkeletonHeader, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

function CardTitle({ button = false }: { button?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div className="space-y-2">
        <Bone className="h-4 w-24" />
        <Bone className="h-3 w-72 max-w-[60vw] bg-slate-100" />
      </div>
      {button && <div className="h-10 w-28 rounded-lg bg-blue-200/70" />}
    </div>
  );
}

/** Same as Field: label, the control, then the hint line. */
function FieldBones({ control }: { control: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex h-5 items-center"><Bone className="h-4 w-32" /></div>
      <div className={control} />
      <div className="flex h-4 items-center"><Bone className="h-3 w-56 max-w-full bg-slate-100" /></div>
    </div>
  );
}

// Payment card (current fee + fee form), Payment QR card (QR image + upload), then the Administrators table.
export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader buttons={0} />
      <SkeletonCard>
        <CardTitle />
        <div className="flex flex-col gap-6 p-5 sm:flex-row sm:items-start">
          <div className="flex w-full shrink-0 flex-col items-center justify-center rounded-lg bg-slate-50 p-6 sm:w-56">
            <div className="flex h-4 items-center"><Bone className="h-3 w-20 bg-slate-200/60" /></div>
            <div className="mt-1 flex h-9 items-center"><Bone className="h-8 w-24" /></div>
          </div>
          <div className="w-full space-y-3 sm:max-w-sm">
            <FieldBones control="h-10 w-full rounded-lg border border-slate-200 bg-slate-50" />
            <div className="h-10 w-24 rounded-lg bg-blue-200/70" />
          </div>
        </div>
      </SkeletonCard>
      <SkeletonCard className="mt-6">
        <CardTitle />
        <div className="flex flex-col gap-6 p-5 sm:flex-row sm:items-start">
          <div className="flex w-full shrink-0 flex-col items-center justify-center gap-2 rounded-lg bg-slate-50 p-3 sm:w-56">
            <div className="h-56 w-44 rounded-md bg-slate-200/70" />
            <div className="flex h-4 items-center"><Bone className="h-3 w-32 bg-slate-200/60" /></div>
          </div>
          <div className="w-full sm:max-w-sm">
            <FieldBones control="h-[42px] w-full rounded-lg border border-dashed border-slate-300" />
          </div>
        </div>
      </SkeletonCard>
      <SkeletonCard className="mt-6">
        <CardTitle button />
        <SkeletonTable
          rows={5}
          columns={[
            { bone: "w-20" },
            { bone: "w-3/4" },
            { width: "7.5rem", bone: "w-16" },
            { width: "9rem", kind: "badge", bone: "w-20" },
            { width: "7rem", kind: "badge" },
            { width: "10.5rem", bone: "w-28" },
            { width: "8.5rem", right: true, buttons: ["w-8", "w-8", "w-8"] },
          ]}
        />
      </SkeletonCard>
    </SkeletonPage>
  );
}
