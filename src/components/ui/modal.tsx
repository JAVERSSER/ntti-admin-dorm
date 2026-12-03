"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "./cn";
import { useT } from "@/i18n/client";

const noop = () => () => {};

/** Open modals, oldest first: Escape and Tab belong to the last one (a confirm opened from a form). */
const stack: symbol[] = [];

/**
 * Lock the page behind the modal. `overflow: hidden` on <html> alone is ignored for touch
 * scrolling by iOS Safari and some Android browsers, so the body is pinned in place and the
 * scroll position is put back on close. Nested modals keep the first lock.
 */
let locks = 0;
let unlockPage: (() => void) | null = null;
function lockScroll() {
  if (locks++ === 0) {
    const { body, documentElement: html } = document;
    const y = window.scrollY || html.scrollTop || 0;
    const before = [html.style.overflow, body.style.position, body.style.top, body.style.left, body.style.right, body.style.width];
    html.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${y}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    unlockPage = () => {
      [html.style.overflow, body.style.position, body.style.top, body.style.left, body.style.right, body.style.width] = before;
      window.scrollTo(0, y);
    };
  }
  return () => {
    if (--locks === 0) {
      unlockPage?.();
      unlockPage = null;
    }
  };
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

/**
 * A centred pop-up box over a dimmed page. A plain fixed overlay drawn into <body> (not a
 * native <dialog>), with its layout in globals.css (.modal-overlay / .modal-panel), so it
 * works the same in old and new Safari, Chrome, Edge, Firefox, Samsung Internet and phone
 * browsers such as Vivo's. Escape, a click on the dimmed area or the X close it.
 * Open modals carry data-modal, so other code can tell one is open.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  // Always call the latest onClose from the key handler without re-running the effect.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  // Portals need document.body: only after the first render in the browser.
  const mounted = useSyncExternalStore(noop, () => true, () => false);

  useEffect(() => {
    if (!open) return;
    const me = Symbol("modal");
    stack.push(me);
    const opener = document.activeElement as HTMLElement | null;
    const unlock = lockScroll();

    // Focus the field marked autoFocus if there is one, else the box itself.
    const raf = requestAnimationFrame(() => {
      const p = panel.current;
      if (p && !p.contains(document.activeElement)) p.focus();
    });

    function onKey(e: KeyboardEvent) {
      if (stack[stack.length - 1] !== me || e.defaultPrevented) return;
      if (e.key === "Escape" || e.key === "Esc") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      // Keep Tab inside the box while it is open.
      if (e.key === "Tab" && panel.current) {
        const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
        if (items.length === 0) {
          e.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === first || active === panel.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      const i = stack.indexOf(me);
      if (i !== -1) stack.splice(i, 1);
      unlock();
      // Back to the button that opened it, if it is still on the page.
      if (opener && document.contains(opener)) {
        try {
          opener.focus({ preventScroll: true });
        } catch {
          opener.focus();
        }
      }
    };
  }, [open]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      data-modal=""
      className="modal-overlay"
      // A press that starts and ends on the dimmed area closes it (not a text selection that ends there).
      onMouseDown={(e) => {
        (e.currentTarget as HTMLElement).dataset.down = e.target === e.currentTarget ? "1" : "";
      }}
      onClick={(e) => {
        const startedOutside = (e.currentTarget as HTMLElement).dataset.down !== "";
        if (e.target === e.currentTarget && startedOutside) closeRef.current();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "modal-panel whitespace-normal break-words rounded-xl border border-slate-200 bg-surface text-left text-sm font-normal text-slate-700 shadow-xl outline-none",
          size === "sm" && "max-w-sm",
          size === "md" && "max-w-lg",
          size === "lg" && "max-w-2xl",
          size === "xl" && "max-w-4xl",
        )}
      >
        <div className="modal-head flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {description && <div className="mt-1 text-sm text-slate-500">{description}</div>}
          </div>
          <button type="button" onClick={() => closeRef.current()} className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label={t("Close")}>
            <X className="h-5 w-5" />
          </button>
        </div>
        {children && <div className="modal-body px-5 py-4">{children}</div>}
        {footer && (
          <div
            className={cn(
              "modal-foot flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3",
              // Phones: every footer button the same size (also a small one, e.g. Record all unpaid), and a long
              // label (Khmer has no spaces) wraps inside its half instead of running to the edge.
              "max-sm:items-stretch max-sm:[&>button]:h-auto max-sm:[&>button]:min-h-11 max-sm:[&>button]:px-3 max-sm:[&>button]:py-1.5 max-sm:[&>button]:text-sm max-sm:[&>button]:leading-snug max-sm:[&>button]:whitespace-normal max-sm:[&>button]:[overflow-wrap:anywhere] max-sm:[&_svg]:shrink-0",
            )}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
