import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="mb-4 sm:mb-6">
      {back && (
        <Link href={back.href} className="mb-2 inline-flex items-center text-sm text-slate-500 hover:text-slate-800">
          <ChevronLeft className="h-4 w-4" /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{title}</h1>
          {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
        </div>
        {/* page-actions: on phones an even 2-column grid of full-width buttons (globals.css). */}
        {/* Phones: buttons side by side stretch to the same height (a button alone on its row, e.g. Refresh, stays small), with less side padding so labels fit on one line. */}
        {actions && (
          <div className="page-actions ml-auto flex flex-wrap items-center justify-end gap-2 max-sm:items-stretch max-sm:[&>a]:gap-1.5 max-sm:[&>a]:px-2.5 max-sm:[&>button]:gap-1.5 max-sm:[&>button]:px-2.5 max-sm:[&>*>button]:px-2.5">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
