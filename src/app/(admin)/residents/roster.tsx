"use client";

import { useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { formatNumber } from "@/lib/format";
import { nameKey } from "@/lib/match";
import { Card } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { SortableTable } from "@/components/ui/sortable-table";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/components/ui/cn";
import { Badge } from "@/components/ui/badge";
import { ResidentActions } from "./residents-board";
import type { ResidentFormOptions } from "./resident-form";
import type { DormResident } from "@/lib/types";
import { useT } from "@/i18n/client";

/** Search by phone: digits only, so "012345" finds "012 345 678". */
function phoneMatch(phone: string | null, q: string): boolean {
  const d = q.replace(/\D/g, "");
  return d.length >= 3 && !!phone && phone.replace(/\D/g, "").includes(d);
}

/** Student list for Setup → Residents: who they are and the buttons to manage them, nothing about payments. */
export function ResidentsRoster({ rows, rooms, formOptions }: { rows: DormResident[]; rooms: string[]; formOptions: ResidentFormOptions }) {
  const t = useT();
  const params = useSearchParams();
  const pathname = usePathname();
  // In the address bar (?show=moved) so the Export buttons follow the tab.
  const showMoved = params.get("show") === "moved";
  const setShowMoved = (moved: boolean) => {
    const sp = new URLSearchParams(params.toString());
    if (moved) sp.set("show", "moved");
    else sp.delete("show");
    window.history.replaceState(null, "", `${pathname}?${sp}`);
  };
  const room = params.get("room") ?? "";
  const qRaw = (params.get("q") ?? "").trim();
  const q = nameKey(qRaw);

  const active = useMemo(() => rows.filter((r) => r.is_active), [rows]);
  const moved = useMemo(() => rows.filter((r) => !r.is_active), [rows]);
  const list = showMoved ? moved : active;
  const visible = list.filter(
    (r) => (!room || r.room === room) && (!q || nameKey(r.full_name).includes(q) || r.room.toLowerCase().includes(qRaw.toLowerCase()) || phoneMatch(r.phone, qRaw)),
  );

  const roomCounts = new Map<string, number>();
  for (const r of list) roomCounts.set(r.room, (roomCounts.get(r.room) ?? 0) + 1);
  const roomOptions = rooms
    .filter((v) => roomCounts.has(v) || v === room)
    .map((v) => ({ value: v, label: `${v} (${formatNumber(roomCounts.get(v) ?? 0)})` }));

  const tabs = [
    { moved: false, label: t("Living here"), count: active.length },
    { moved: true, label: t("Moved out"), count: moved.length },
  ];

  return (
    <Card>
      <div role="tablist" aria-label={t("Residents")} className="flex gap-1 border-b border-slate-100 px-4 pt-3">
        {tabs.map((tab) => {
          const on = tab.moved === showMoved;
          return (
            <button
              key={String(tab.moved)}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setShowMoved(tab.moved)}
              className={cn(
                "-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition",
                on ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800",
              )}
            >
              {tab.label}
              <span className={cn("rounded-full px-1.5 text-xs tabular-nums", on ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-500")}>
                {formatNumber(tab.count)}
              </span>
            </button>
          );
        })}
      </div>
      <FilterBar local searchPlaceholder={t("Search name, room or phone…")} filters={[{ name: "room", label: t("Room"), options: roomOptions }]} />

      {visible.length === 0 ? (
        <EmptyState
          title={t("No residents found")}
          description={rows.length === 0 ? t("Add residents one by one, or upload the Excel file.") : t("Try another filter, or add residents.")}
        />
      ) : (
        <SortableTable
          columns={[
            { label: t("Room"), sortable: true, width: "5.5rem", cellClassName: "font-semibold text-slate-900" },
            { label: t("Name"), sortable: true },
            { label: t("Phone"), sortable: true, width: "9rem", cellClassName: "tabular-nums" },
            { label: t("School"), sortable: true, width: "7rem" },
            { label: t("Degree / Major / Grade"), sortable: true },
            { label: t("Actions"), width: "8.5rem", noClip: true, className: "text-right" },
          ]}
          rows={visible.map((r) => ({
            key: r.id,
            values: [r.room, r.full_name, r.phone, r.institution, r.major ?? [r.degree, r.grade].filter(Boolean).join(" ")],
            cells: [
              r.room,
              <div key="n">
                <div className="font-medium text-slate-900">
                  {r.full_name}
                  {r.is_room_head && <Badge tone="purple" className="ml-1.5 align-middle">{t("Room head")}</Badge>}
                </div>
                {r.note && <div className="text-xs text-slate-500">{r.note}</div>}
              </div>,
              r.phone ? <a key="p" href={`tel:${r.phone.replace(/[^0-9+]/g, "")}`} className="text-blue-600 hover:underline">{r.phone}</a> : "—",
              r.institution ?? "—",
              <div key="d">
                <div>{r.major ?? "—"}</div>
                <div className="text-xs text-slate-500">{[r.degree, r.grade].filter(Boolean).join(" · ")}</div>
              </div>,
              <ResidentActions key="a" r={r} formOptions={formOptions} />,
            ],
          }))}
        />
      )}
    </Card>
  );
}
