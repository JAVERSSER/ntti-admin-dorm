"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "./toast";
import type { ActionResult } from "@/lib/types";
import { useT } from "@/i18n/client";

/**
 * Run a server action from a client component: pending state, toast feedback,
 * field errors, and a router refresh on success.
 * Fixed English messages from the server are translated here; messages with names or
 * numbers in them are translated by the action itself (getT).
 */
export function useAction<A extends unknown[], T>(
  action: (...args: A) => Promise<ActionResult<T>>,
  opts?: { onSuccess?: (data?: T) => void; refresh?: boolean; silent?: boolean },
) {
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const toast = useToast();
  const router = useRouter();
  const t = useT();

  function run(...args: A) {
    startTransition(async () => {
      try {
        const res = await action(...args);
        if (res.ok) {
          setFieldErrors({});
          if (!opts?.silent && res.message) toast.success(t(res.message));
          if (opts?.refresh !== false) router.refresh();
          opts?.onSuccess?.(res.data);
        } else {
          setFieldErrors(res.fieldErrors ?? {});
          toast.error(t(res.error));
        }
      } catch {
        toast.error(t("Network or server error. Please try again."));
      }
    });
  }

  return { run, pending, fieldErrors, setFieldErrors };
}
