"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "./button";
import { useAction } from "./use-action";
import type { ActionResult } from "@/lib/types";
import { useT } from "@/i18n/client";

/** ↑ / ↓ buttons that move a row one place in a list's display order. */
export function MoveButtons({
  position,
  first,
  last,
  onMove,
}: {
  /** 1-based place in the list, shown next to the buttons. */
  position: number;
  first: boolean;
  last: boolean;
  onMove: (direction: "up" | "down") => Promise<ActionResult>;
}) {
  const t = useT();
  const { run, pending } = useAction(onMove, { silent: true });

  return (
    <div className="flex items-center gap-1">
      <span className="w-6 tabular-nums text-slate-500">{position}</span>
      <Button
        size="sm"
        variant="ghost"
        className="h-7 w-7 px-0"
        disabled={first || pending}
        onClick={() => run("up")}
        title={t("Move up")}
        aria-label={t("Move up")}
      >
        <ChevronUp className="h-4 w-4" />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="h-7 w-7 px-0"
        disabled={last || pending}
        onClick={() => run("down")}
        title={t("Move down")}
        aria-label={t("Move down")}
      >
        <ChevronDown className="h-4 w-4" />
      </Button>
    </div>
  );
}
