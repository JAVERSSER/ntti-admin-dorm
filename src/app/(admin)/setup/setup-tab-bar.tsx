"use client";

import { Suspense, use, useState } from "react";
import Link from "next/link";
import { cn } from "@/components/ui/cn";
import type { SetupTab } from "./tabs";

export type SetupTabCounts = Record<SetupTab, number | null>;

/**
 * The six Setup tabs. The clicked tab turns blue at once, before the server answers,
 * and each tab's number fills in when the counts arrive (they never hold up the page).
 */
export function SetupTabBar({
  tab,
  tabs,
  label,
  counts,
}: {
  tab: SetupTab;
  tabs: { key: SetupTab; label: string }[];
  label: string;
  counts: Promise<SetupTabCounts>;
}) {
  // The tab clicked while `tab` was open; forgotten as soon as the page moves to another tab.
  const [clicked, setClicked] = useState<{ from: SetupTab; to: SetupTab } | null>(null);
  const active = clicked && clicked.from === tab ? clicked.to : tab;

  return (
    <nav aria-label={label} className="mb-4 flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_rgb(226_232_240)]">
      {tabs.map(({ key, label }) => (
        <Link
          key={key}
          href={`/setup?tab=${key}`}
          scroll={false}
          onClick={() => setClicked({ from: tab, to: key })}
          aria-current={key === active ? "page" : undefined}
          className={cn(
            "whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium",
            key === active ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800",
          )}
        >
          {label}
          <Suspense fallback={<span className="ml-1.5 inline-block h-4 w-6 rounded-full bg-slate-100 align-middle" />}>
            <TabCount counts={counts} tabKey={key} active={key === active} />
          </Suspense>
        </Link>
      ))}
    </nav>
  );
}

function TabCount({ counts, tabKey, active }: { counts: Promise<SetupTabCounts>; tabKey: SetupTab; active: boolean }) {
  const n = use(counts)[tabKey];
  if (n == null) return null;
  return (
    <span
      className={cn(
        "ml-1.5 rounded-full px-1.5 py-0.5 text-xs tabular-nums",
        active ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-500",
      )}
    >
      {n}
    </span>
  );
}
