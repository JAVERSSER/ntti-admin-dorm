"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useT } from "@/i18n/client";

/** A page (or its loading skeleton) still waiting after this long is loaded again from scratch. */
export const SLOW_MS = 8_000;
/** The loading bar only shows for waits longer than this, so quick clicks don't flash. */
const BAR_DELAY_MS = 250;
/** One automatic reload per page in this time: if the reload is slow too, ask instead of looping. */
const RELOAD_GAP_MS = 60_000;
const RELOAD_KEY = "slow-reload";

/**
 * Loads `url` (default: the current page) from scratch, unless that was already done for it
 * in the last minute. Returns false when it did not reload.
 */
function reloadOnce(url = window.location.href): boolean {
  if (!navigator.onLine) return false;
  const target = new URL(url, window.location.href);
  const key = target.pathname + target.search;
  try {
    const last = JSON.parse(sessionStorage.getItem(RELOAD_KEY) ?? "null") as { key: string; at: number } | null;
    if (last && last.key === key && Date.now() - last.at < RELOAD_GAP_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, JSON.stringify({ key, at: Date.now() }));
  } catch {
    // No sessionStorage (private mode): reload anyway.
  }
  window.location.assign(target.href);
  return true;
}

// --- The page being opened (from a link click or a filter change), shared by the whole app. ---

let pending: { url: string; at: number } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Call right before router.push / router.replace, so a slow change gets the loading bar and the reload. */
export function startNavigation(url: string) {
  const target = new URL(url, window.location.href);
  if (target.pathname + target.search === window.location.pathname + window.location.search) return;
  pending = { url: target.href, at: Date.now() };
  emit();
}

function endNavigation() {
  if (!pending) return;
  pending = null;
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/**
 * Put once in the app shell (inside <Suspense>). Watches every link click and filter change:
 * shows a thin bar at the top while the next page loads, and if it takes longer than SLOW_MS
 * loads that page from scratch (a normal browser reload).
 */
export function NavigationWatch() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const nav = useSyncExternalStore(subscribe, () => pending, () => null);
  // How far the current wait has gone: "bar" after BAR_DELAY_MS, "stuck" if it is still waiting after a reload.
  const [phase, setPhase] = useState<{ nav: typeof nav; step: "bar" | "stuck" } | null>(null);
  const step = nav && phase?.nav === nav ? phase.step : null;

  // The address changed: the new page (or its skeleton) is on screen.
  useEffect(() => endNavigation(), [pathname, search]);

  // Every same-site link click in the app, including <Link>.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href);
      if (url.origin !== window.location.origin) return;
      // API routes and file downloads (Excel / PDF exports, the sample file) are not pages.
      if (/^\/api\/|\/(export|export-excel|print|sample|slip|unpaid|unpaid-excel)$/.test(url.pathname)) return;
      startNavigation(url.href);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Wake up once the bar should show, and once the wait is too long.
  useEffect(() => {
    if (!nav) return;
    const wait = (ms: number, fn: () => void) => setTimeout(fn, Math.max(0, nav.at + ms - Date.now()));
    const bar = wait(BAR_DELAY_MS, () => setPhase({ nav, step: "bar" }));
    const slow = wait(SLOW_MS, () => {
      if (pending === nav && !reloadOnce(nav.url)) setPhase({ nav, step: "stuck" });
    });
    return () => {
      clearTimeout(bar);
      clearTimeout(slow);
    };
  }, [nav]);

  if (!nav || !step) return null;
  return (
    <>
      <LoadingBar />
      {/* Still waiting after the reload was already tried in the last minute. */}
      {step === "stuck" && <StuckNotice url={nav.url} />}
    </>
  );
}

/** Put inside a loading skeleton: if it is still on screen after SLOW_MS, the page is loaded again. */
export function ReloadIfStuck() {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!reloadOnce()) setStuck(true);
    }, SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!stuck) return null;
  return <StuckNotice />;
}

/** Shown instead of reloading again: the page was already reloaded in the last minute. */
function StuckNotice({ url }: { url?: string }) {
  const t = useT();
  return (
    <div role="alert" className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-fit items-center gap-3 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
      {t("This page is taking long to load.")}
      <button
        type="button"
        onClick={() => (url ? window.location.assign(url) : window.location.reload())}
        className="rounded-md bg-white/15 px-3 py-1 font-medium hover:bg-white/25"
      >
        {t("Refresh")}
      </button>
    </div>
  );
}

function LoadingBar() {
  const t = useT();
  return (
    <div role="progressbar" aria-label={t("Loading")} className="fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden bg-blue-100">
      <div className="h-full w-1/3 slow-reload-bar bg-blue-600" />
    </div>
  );
}
