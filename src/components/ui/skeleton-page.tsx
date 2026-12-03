"use client";

import type { ReactNode } from "react";
import { useT } from "@/i18n/client";
import { ReloadIfStuck } from "./slow-reload";

/**
 * The loading wrapper: labelled "Loading" for screen readers, in the admin's language.
 * A client component (useT), because skeleton.tsx is also imported by client components.
 */
export function SkeletonPage({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <div className="skeleton" aria-busy="true" aria-label={t("Loading")}>
      {children}
      {/* Still loading after a few seconds: load the page again. */}
      <ReloadIfStuck />
    </div>
  );
}
