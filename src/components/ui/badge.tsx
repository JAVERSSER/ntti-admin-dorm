"use client";

import { cn } from "./cn";
import { useT } from "@/i18n/client";

type Tone = "green" | "red" | "rose" | "yellow" | "gray" | "blue" | "orange" | "purple";

const tones: Record<Tone, string> = {
  green: "bg-emerald-50 text-emerald-700 dark:text-emerald-400 ring-emerald-600/20",
  red: "bg-red-50 text-red-700 dark:text-red-400 ring-red-600/20",
  rose: "bg-rose-50 text-rose-700 dark:text-rose-400 ring-rose-600/20",
  yellow: "bg-amber-50 text-amber-800 ring-amber-600/20",
  gray: "bg-slate-100 text-slate-600 ring-slate-500/20",
  blue: "bg-blue-50 text-blue-700 dark:text-blue-400 ring-blue-600/20",
  orange: "bg-orange-50 text-orange-700 dark:text-orange-400 ring-orange-600/20",
  purple: "bg-violet-50 text-violet-700 dark:text-violet-400 ring-violet-600/20",
};

export function Badge({ tone = "gray", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone], className)}>
      {children}
    </span>
  );
}

const STATUS: Record<string, { tone: Tone; label: string }> = {
  pending: { tone: "yellow", label: "Waiting for review" },
  approved: { tone: "blue", label: "Approved" },
  rejected: { tone: "rose", label: "Rejected" },
  active: { tone: "blue", label: "Active" },
  inactive: { tone: "gray", label: "Inactive" },
};

export function StatusBadge({ status }: { status: string }) {
  const t = useT();
  const s = STATUS[status] ?? { tone: "gray" as Tone, label: status };
  return <Badge tone={s.tone}>{t(s.label)}</Badge>;
}
