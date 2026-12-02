import type { ReactNode } from "react";
import { Bone, SkeletonCard, SkeletonHeader, SkeletonPage, SkeletonTable } from "@/components/ui/skeleton";

/** Same as CardHeader: text-sm title (20px line), text-xs description lines (16px), actions on the right. */
function CardTitle({ lines = 1, actions }: { lines?: number; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div className="min-w-0 flex-1">
        <div className="flex h-5 items-center"><Bone className="h-4 w-24" /></div>
        <div className="mt-0.5">
          {Array.from({ length: lines }).map((_, i) => (
            <div key={i} className="flex h-4 items-center">
              <Bone className={i === lines - 1 ? "h-3 w-72 max-w-[60vw] bg-slate-100" : "h-3 w-full max-w-xl bg-slate-100"} />
            </div>
          ))}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Same as Field: label, the control, then the hint line. */
function FieldBones({ control, inner }: { control: string; inner?: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex h-5 items-center"><Bone className="h-4 w-32" /></div>
      <div className={control}>{inner}</div>
      <div className="flex h-4 items-center"><Bone className="h-3 w-56 max-w-full bg-slate-100" /></div>
    </div>
  );
}

// Monthly fee / Payments today tiles, Payment card (current fee + fee form), Payment schedule card
// (default schedule, closed message), Export report card (header only:
// month select + button), then the Administrators table.
export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader buttons={0} />

      {/* Today: Monthly fee, Payments today, Payment QR (label, text-xl value, small line). */}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-surface p-4 shadow-sm">
            <div className="flex h-4 items-center"><Bone className="h-3 w-24 bg-slate-200/60" /></div>
            <div className="mt-1 flex h-7 items-center"><Bone className="h-6 w-20" /></div>
            <div className="mt-0.5 flex h-4 items-center"><Bone className="h-3 w-32 bg-slate-100" /></div>
            {i === 2 && <div className="mt-2 h-8 w-24 rounded-lg border border-slate-300 bg-surface" />}
          </div>
        ))}
      </div>

      <SkeletonCard>
        <CardTitle lines={2} />
        <div className="flex flex-col gap-6 p-5 sm:flex-row sm:items-start">
          <div className="flex w-full shrink-0 flex-col items-center justify-center rounded-lg bg-slate-50 p-6 sm:w-56">
            <div className="flex h-4 items-center"><Bone className="h-3 w-20 bg-slate-200/60" /></div>
            <div className="mt-1 flex h-9 items-center"><Bone className="h-8 w-24" /></div>
          </div>
          <div className="w-full sm:max-w-sm">
            {/* Fee input with Save beside it. */}
            <FieldBones control="flex gap-2" inner={
              <>
                <div className="h-10 flex-1 rounded-lg border border-slate-200 bg-slate-50" />
                <div className="h-10 w-20 shrink-0 rounded-lg bg-blue-200/70" />
              </>
            } />
          </div>
        </div>
      </SkeletonCard>

      <SkeletonCard className="mt-6">
        <CardTitle lines={2} />
        <div className="space-y-6 p-5">
          {/* Default schedule: title, then Month / Open date / Close date / Save, then the summary line. */}
          <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:bg-transparent">
            <div className="flex h-6 items-center gap-2">
              <div className="h-4 w-4 rounded bg-slate-200/80" />
              <Bone className="h-4 w-32" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[16rem_16rem_16rem_auto]">
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-1.5">
                  <div className="flex h-5 items-center"><Bone className="h-4 w-20" /></div>
                  <div className="h-10 w-full rounded-lg border border-slate-200 bg-surface" />
                </div>
              ))}
              <div className="space-y-1.5">
                <span aria-hidden className="hidden text-sm sm:block">&nbsp;</span>
                <div className="h-10 w-full rounded-lg bg-blue-200/70 sm:w-20" />
              </div>
            </div>
            <div className="flex h-9 items-center rounded-lg bg-blue-50 px-3 dark:bg-blue-600/15">
              <Bone className="h-3 w-full max-w-2xl bg-blue-200/50" />
            </div>
          </div>

          {/* Message when payment time has ended: label, 2-line textarea, hint, Save. */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <FieldBones control="h-16 w-full rounded-lg border border-slate-200 bg-slate-50" />
            <div className="h-10 w-20 rounded-lg border border-slate-300 bg-surface" />
          </div>
        </div>
      </SkeletonCard>

      <SkeletonCard className="mt-6">
        <CardTitle
          lines={2}
          actions={
            <>
              <div className="h-10 w-44 rounded-lg border border-slate-200 bg-slate-50" />
              <div className="h-10 w-48 rounded-lg bg-blue-200/70" />
            </>
          }
        />
      </SkeletonCard>
      <SkeletonCard className="mt-6">
        <CardTitle actions={<div className="h-8 w-36 rounded-lg bg-blue-200/70" />} />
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
