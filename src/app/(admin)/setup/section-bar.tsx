import type { ReactNode } from "react";

/** The line above each Setup tab's table: what the list is for, and its Add button. */
export function SectionBar({ description, actions }: { description: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <p className="min-w-0 text-sm text-slate-500">{description}</p>
      {actions && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  );
}
