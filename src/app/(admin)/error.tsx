"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border border-red-200 bg-surface p-8 text-center shadow-sm">
      <AlertTriangle className="mx-auto h-10 w-10 text-red-500" />
      <h2 className="mt-4 text-lg font-semibold text-slate-900">{t("Something went wrong")}</h2>
      <p className="mt-2 text-sm text-slate-500">
        {error.message ? t(error.message) : t("An unexpected error occurred while loading this page.")}
      </p>
      {error.digest && <p className="mt-2 font-mono text-xs text-slate-400">{t("Ref: {digest}", { digest: error.digest })}</p>}
      <Button className="mt-6" onClick={reset}>{t("Try again")}</Button>
    </div>
  );
}
