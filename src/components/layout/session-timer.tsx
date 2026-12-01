"use client";

import { useEffect } from "react";

/**
 * Sends the admin to the login page as soon as their 8-hour login is over, even if
 * the tab is left open and idle. Reloading lets the proxy end the session and redirect.
 * Also checked when the tab is shown again, since timers pause while a laptop sleeps.
 */
export function SessionTimer({ expiresAt }: { expiresAt: number | null }) {
  useEffect(() => {
    if (expiresAt === null) return;
    const check = () => {
      if (Date.now() >= expiresAt) window.location.reload();
    };
    const timer = setTimeout(check, Math.max(0, expiresAt - Date.now()) + 1000);
    const onShow = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [expiresAt]);

  return null;
}
