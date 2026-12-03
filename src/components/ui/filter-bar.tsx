"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search, SlidersHorizontal, X } from "lucide-react";
import { Input, Select } from "./field";
import { cn } from "./cn";
import { useT } from "@/i18n/client";
import { startNavigation } from "./slow-reload";

export interface FilterDef {
  name: string;
  label: string;
  options: { value: string; label: string }[];
}

/** URL-driven search + filters (server components read searchParams). */
export function FilterBar({
  searchPlaceholder,
  filters = [],
  moreFilters = [],
  local = false,
  actions,
  actionsRow = false,
  children,
}: {
  searchPlaceholder?: string;
  filters?: FilterDef[];
  /** Less-used filters, shown after pressing "More filters". */
  moreFilters?: FilterDef[];
  /** Filter in the browser: only the address bar changes, the server is not asked for a new page. */
  local?: boolean;
  /** Buttons at the right end of the search row (e.g. "Add expense"). */
  actions?: React.ReactNode;
  /** Phones: the `actions` buttons get their own full-width row under the search (for two or more long buttons). */
  actionsRow?: boolean;
  children?: React.ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  const first = useRef(true);

  function update(next: Record<string, string>) {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    sp.delete("page");
    const url = `${pathname}${sp.size ? `?${sp}` : ""}`;
    if (local) window.history.replaceState(null, "", url);
    else {
      startNavigation(url);
      startTransition(() => router.replace(url, { scroll: false }));
    }
  }

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => update({ q: q.trim() }), local ? 120 : 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const moreActive = moreFilters.filter((f) => params.get(f.name)).length;
  const [showMore, setShowMore] = useState(moreActive > 0);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const morePanelRef = useRef<HTMLDivElement>(null);

  // Close "More filters" when clicking anywhere outside the button/panel, or pressing Escape.
  useEffect(() => {
    if (!showMore) return;
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node;
      if (moreBtnRef.current?.contains(t) || morePanelRef.current?.contains(t)) return;
      setShowMore(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setShowMore(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [showMore]);

  const active = [...filters, ...moreFilters].some((f) => params.get(f.name)) || params.get("q");

  function clearAll() {
    setQ("");
    update(Object.fromEntries([...filters, ...moreFilters].map((f) => [f.name, ""]).concat([["q", ""]])));
  }

  const renderSelect = (f: FilterDef) => (
    <Select
      key={f.name}
      aria-label={f.label}
      title={f.label}
      value={params.get(f.name) ?? ""}
      onChange={(e) => update({ [f.name]: e.target.value })}
      className={cn("w-full min-w-0 truncate", params.get(f.name) && "border-blue-300 bg-blue-50/60 font-medium text-blue-800")}
    >
      <option value="">{t("{label}: All", { label: f.label })}</option>
      {f.options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </Select>
  );

  const hasControls = Boolean(children) || filters.length > 0 || moreFilters.length > 0;

  // ✕ inside the search box (right end): clears the search and every filter. Shown only when something is set.
  const clearButton = (
    <button
      type="button"
      onClick={clearAll}
      disabled={!active}
      // Icon only; the word stays as the tooltip and for screen readers.
      aria-label={t("Clear")}
      title={t("Clear")}
      className={cn(
        "inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800",
        searchPlaceholder && "absolute right-1 top-1/2 -translate-y-1/2",
        !active && "invisible",
      )}
    >
      <X className="h-4 w-4" />
    </button>
  );

  // Fixed layout so nothing jumps: search + (reserved) spinner/Clear on top, filters in an even grid below.
  return (
    <div className="space-y-3 border-b border-slate-100 p-3 sm:p-4">
      <div className={cn("flex items-center gap-2", actionsRow && "max-sm:flex-wrap")}>
        {searchPlaceholder ? (
          <div className="relative min-w-0 flex-1 lg:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={searchPlaceholder}
              // Room on the right for the ✕; the browser's own clear button is hidden so there is only one.
              className="pl-9 pr-10 [&::-webkit-search-cancel-button]:appearance-none"
              aria-label={t("Search")}
            />
            {clearButton}
          </div>
        ) : (
          <div className="flex-1" />
        )}
        <div
          className={cn(
            "ml-auto flex shrink-0 items-center gap-2",
            // Phones: a row of its own; the buttons share it evenly and long labels wrap inside them.
            actionsRow && "max-sm:ml-0 max-sm:w-full max-sm:items-stretch max-sm:[&>button]:h-auto max-sm:[&>button]:min-h-11 max-sm:[&>button]:min-w-0 max-sm:[&>button]:flex-1 max-sm:[&>button]:whitespace-normal max-sm:[&>button]:py-1.5 max-sm:[&>button]:leading-tight",
          )}
        >
          {/* Phones: no room kept for the spinner while hidden, so the search box is full width. */}
          <Loader2 className={cn("h-4 w-4 animate-spin text-slate-400", !pending && "invisible max-sm:hidden")} aria-hidden={!pending} />
          {!searchPlaceholder && clearButton}
          {actions}
        </div>
      </div>
      {hasControls && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
          {children}
          {filters.map(renderSelect)}
          {moreFilters.length > 0 && (
            <button
              ref={moreBtnRef}
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              className={cn(
                "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition",
                showMore || moreActive ? "border-blue-300 bg-blue-50/60 text-blue-800" : "border-slate-300 bg-surface text-slate-700 hover:bg-slate-50",
              )}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {t("More filters")}
              {moreActive > 0 && <span className="rounded-full bg-blue-600 px-1.5 text-xs text-white">{moreActive}</span>}
            </button>
          )}
        </div>
      )}
      {showMore && moreFilters.length > 0 && (
        <div ref={morePanelRef} className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
          {moreFilters.map(renderSelect)}
        </div>
      )}
      {/* Hidden filters stay visible as chips, each removable with one click. */}
      {!showMore && moreActive > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">{t("Filtered by")}:</span>
          {moreFilters
            .filter((f) => params.get(f.name))
            .map((f) => {
              const value = params.get(f.name)!;
              const label = f.options.find((o) => o.value === value)?.label.replace(/\s*\(\d+\)$/, "") ?? value;
              return (
                <button
                  key={f.name}
                  type="button"
                  onClick={() => update({ [f.name]: "" })}
                  className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50/60 px-2.5 py-1 font-medium text-blue-800 hover:bg-blue-100"
                  aria-label={t("Remove filter {label}", { label: `${f.label}: ${label}` })}
                >
                  {f.label}: {label}
                  <X className="h-3 w-3" />
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}
