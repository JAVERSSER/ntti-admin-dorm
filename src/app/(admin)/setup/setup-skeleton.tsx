"use client";

import { useSearchParams } from "next/navigation";
import { Bone, SkeletonCard, SkeletonTable, type SkeletonColumn } from "@/components/ui/skeleton";
import { ReloadIfStuck } from "@/components/ui/slow-reload";
import { SETUP_TABS, toSetupTab, type SetupTab } from "./tabs";

/** "Order" column of Degrees / Majors / Grades: the number and the two 28px move buttons. */
const ORDER: SkeletonColumn = { width: "8rem", bone: "w-16" };
/** Total students, centred. */
const TOTAL: SkeletonColumn = { width: "10rem", bone: "w-8" };
const STATUS: SkeletonColumn = { width: "7rem", kind: "badge" };

/** Same columns as each tab's SortableTable (see ../<list>/section.tsx and ../residents/roster.tsx). */
const COLUMNS: Record<Exclude<SetupTab, "residents">, SkeletonColumn[]> = {
  rooms: [{ bone: "w-12" }, { width: "10rem", bone: "w-24" }, TOTAL, STATUS, { width: "12rem", right: true, buttons: ["w-14", "w-14"] }],
  schools: [{ width: "7rem", bone: "w-12" }, { bone: "w-3/4" }, TOTAL, STATUS, { width: "16rem", right: true, buttons: ["w-14", "w-20", "w-14"] }],
  degrees: [ORDER, { bone: "w-1/2" }, TOTAL, STATUS, { width: "12rem", right: true, buttons: ["w-14", "w-14"] }],
  majors: [ORDER, { bone: "w-1/2" }, TOTAL, STATUS, { width: "12rem", right: true, buttons: ["w-14", "w-14"] }],
  grades: [ORDER, { bone: "w-1/2" }, TOTAL, STATUS, { width: "12rem", right: true, buttons: ["w-14", "w-14"] }],
};

/** Reads ?tab= so the placeholder matches the tab being opened. */
export function SetupSkeletonFromUrl() {
  return <SetupSkeleton tab={toSetupTab(useSearchParams().get("tab"))} />;
}

/** Page header, the tab bar, the tab's description + buttons, then its list. */
export function SetupSkeleton({ tab }: { tab: SetupTab }) {
  return (
    <>
      {/* Header without buttons. */}
      <div className="mb-6">
        <div className="flex h-7 items-center sm:h-8"><Bone className="h-6 w-24 rounded-md sm:h-7" /></div>
        <div className="mt-1 flex h-5 items-center"><Bone className="h-4 w-96 max-w-[80vw] bg-slate-200/60" /></div>
      </div>

      {/* Tab bar: Residents, Rooms, Schools, Degrees, Majors, Grades, each with its count. */}
      <div className="mb-4 flex gap-1 overflow-hidden shadow-[inset_0_-1px_0_rgb(226_232_240)]">
        {SETUP_TABS.map(({ key }) => (
          <div key={key} className={`flex h-[38px] shrink-0 items-center gap-1.5 border-b-2 px-4 ${key === tab ? "border-blue-600" : "border-transparent"}`}>
            <Bone className={`h-3.5 w-14 ${key === tab ? "bg-blue-200/70" : ""}`} />
            <div className={`h-4 w-6 rounded-full ${key === tab ? "bg-blue-50" : "bg-slate-100"}`} />
          </div>
        ))}
      </div>

      <SetupSectionSkeleton tab={tab} />
    </>
  );
}

/** The open tab's description + buttons, then its list: shown while that tab's data loads. */
export function SetupSectionSkeleton({ tab, watch = false }: { tab: SetupTab; watch?: boolean }) {
  return (
    <>
      {/* Used alone (tab switch, not inside loading.tsx): reload if the tab is too slow. */}
      {watch && <ReloadIfStuck />}
      {/* SectionBar: description on the left, buttons on the right (Residents: Excel, PDF, Upload, Add). */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex h-5 min-w-0 items-center"><Bone className="h-3.5 w-80 max-w-[70vw] bg-slate-200/60" /></div>
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          {tab === "residents" && (
            <>
              <div className="h-10 w-32 rounded-lg border border-slate-300 bg-surface" />
              <div className="h-10 w-28 rounded-lg border border-slate-300 bg-surface" />
              <div className="h-10 w-24 rounded-lg border border-slate-300 bg-surface" />
            </>
          )}
          <div className="h-10 w-32 rounded-lg bg-blue-200/70" />
        </div>
      </div>

      <SkeletonCard>
        {tab === "residents" ? (
          <>
            {/* Living here / Moved out tabs. */}
            <div className="flex gap-1 border-b border-slate-100 px-4 pt-3">
              <div className="-mb-px flex h-9 items-center gap-1.5 border-b-2 border-blue-600 px-3">
                <Bone className="h-3.5 w-20 bg-blue-200/70" />
                <div className="h-4 w-6 rounded-full bg-blue-100" />
              </div>
              <div className="flex h-9 items-center gap-1.5 px-3">
                <Bone className="h-3.5 w-20" />
                <div className="h-4 w-6 rounded-full bg-slate-100" />
              </div>
            </div>
            {/* Search, then the Room filter. */}
            <div className="space-y-3 border-b border-slate-100 p-4">
              <div className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 lg:max-w-md" />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
                <div className="h-10 rounded-lg border border-slate-200 bg-slate-50" />
              </div>
            </div>
            <SkeletonTable
              columns={[
                { width: "5.5rem", bone: "w-10" },
                { kind: "two", bone: "w-3/4" },
                { width: "9rem", bone: "w-20" },
                { width: "7rem", bone: "w-12" },
                { kind: "two", bone: "w-2/3" },
                { width: "8.5rem", right: true, buttons: ["w-8", "w-8", "w-8"] },
              ]}
            />
          </>
        ) : (
          <SkeletonTable rows={8} columns={COLUMNS[tab]} />
        )}
      </SkeletonCard>
    </>
  );
}
