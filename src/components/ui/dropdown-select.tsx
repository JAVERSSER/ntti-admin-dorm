"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "./cn";
import { useT } from "@/i18n/client";

/** Show the search box only when the list is long enough to need it. */
const SEARCH_FROM = 8;
/** Tallest the dropdown gets (px); less when the screen has less room. */
const MAX_HEIGHT = 320;
/** Below this much room under the field, open upwards if there is more room above. */
const MIN_BELOW = 200;
const GAP = 4;
const EDGE = 8;

type Opt = { value: string; label: string; disabled: boolean };
type Pos = { top: number; left: number; width: number; maxHeight: number; height?: number; up: boolean };

/** "A-101", "a 101" and "A101" all match each other. */
function normalize(s: string) {
  return s.toLowerCase().replace(/[\s\-_./]+/g, "");
}

function sameOpts(a: Opt[], b: Opt[]) {
  return a.length === b.length && a.every((o, i) => o.value === b[i].value && o.label === b[i].label && o.disabled === b[i].disabled);
}

function focusQuietly(el: HTMLElement | null | undefined) {
  if (!el) return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
}

export type DropdownSelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  invalid?: boolean;
  wrapperClassName?: string;
  /** Classes for the visible field (the button that opens the dropdown). */
  className?: string;
};

/**
 * Drop-in replacement for a native <select> (same props, same <option> children, same
 * onChange event, works with name / defaultValue / required / form reset).
 *
 * A real <select> stays in the page, hidden, so forms submit and validate exactly as before.
 * The visible part is a button that opens a dropdown list right under it (above it when
 * there is no room below), with a search box for long lists and arrow-key navigation.
 *
 * The list is drawn into <body> with fixed positioning and its layout in globals.css
 * (.select-layer / .select-dropdown / .select-dropdown-list), not the browser's own picker,
 * so it looks and works the same in Safari (old and new), Chrome, Edge, Firefox, Samsung
 * Internet, Vivo / Oppo / Xiaomi browsers and in-app browsers, and opens on top of a Modal.
 * On phones it stays inside the part of the screen the keyboard leaves free while searching.
 */
export const DropdownSelect = forwardRef<HTMLSelectElement, DropdownSelectProps>(function DropdownSelect(
  { id, className, invalid, wrapperClassName, children, disabled, title, "aria-label": ariaLabel, ...props },
  ref,
) {
  const t = useT();
  const select = useRef<HTMLSelectElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useImperativeHandle(ref, () => select.current!);

  const [opts, setOpts] = useState<Opt[]>([]);
  const [current, setCurrent] = useState("");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState<Pos | null>(null);
  const [listLabel, setListLabel] = useState("");
  /** Set when `required` stops the form; cleared once something is picked. */
  const [missing, setMissing] = useState(false);

  /** Copy the options and the chosen value from the hidden <select>. */
  const sync = useCallback(() => {
    const s = select.current;
    if (!s) return;
    const next = Array.from(s.options).map((o) => ({ value: o.value, label: o.text, disabled: o.disabled }));
    setOpts((prev) => (sameOpts(prev, next) ? prev : next));
    setCurrent(s.value);
    if (s.value) setMissing(false);
  }, []);

  // After every render: the options or a controlled value may have changed.
  useLayoutEffect(sync);

  // Uncontrolled selects: keep the label right after a change or a form reset.
  useEffect(() => {
    const s = select.current;
    if (!s) return;
    const form = s.form;
    const onReset = () => setTimeout(sync, 0);
    s.addEventListener("change", sync);
    form?.addEventListener("reset", onReset);
    return () => {
      s.removeEventListener("change", sync);
      form?.removeEventListener("reset", onReset);
    };
  }, [sync]);

  const chosen = opts.find((o) => o.value === current);
  // A disabled first option ("Choose a room") is the placeholder, not a choice.
  const isPlaceholder = !chosen || (chosen.disabled && chosen.value === "");
  const choices = opts.filter((o) => !o.disabled || o.value === current);
  const q = normalize(query);
  const shown = q ? choices.filter((o) => normalize(o.label).includes(q)) : choices;
  const searchable = choices.length >= SEARCH_FROM;

  function show() {
    if (disabled) return;
    const label = id ? Array.from(document.getElementsByTagName("label")).find((l) => l.htmlFor === id) : undefined;
    setListLabel(label?.textContent?.replace(/\*\s*$/, "").trim() || ariaLabel || title || "");
    setPos(null);
    setOpen(true);
  }

  function close() {
    setOpen(false);
  }

  function pick(value: string) {
    const s = select.current;
    if (s && s.value !== value) {
      // Set the value the way the browser does and fire "change", so React's onChange,
      // the form and any listeners all see it like a normal pick.
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      if (setter) setter.call(s, value);
      else s.value = value;
      s.dispatchEvent(new Event("change", { bubbles: true }));
      s.dispatchEvent(new Event("input", { bubbles: true }));
    }
    close();
  }

  /** Place the dropdown under the field (or above it), inside the visible part of the screen. */
  const place = useCallback(() => {
    const tr = trigger.current;
    const p = panel.current;
    const l = list.current;
    if (!tr || !p || !l) return;
    const r = tr.getBoundingClientRect();
    // The visual viewport is the part not covered by a phone keyboard (and not zoomed away).
    const vv = window.visualViewport;
    const viewTop = vv ? vv.offsetTop : 0;
    const viewLeft = vv ? vv.offsetLeft : 0;
    const viewH = vv ? vv.height : window.innerHeight;
    const viewW = vv ? vv.width : document.documentElement.clientWidth || window.innerWidth;

    const natural = (searchBox.current?.offsetHeight ?? 0) + l.scrollHeight + 2; // 2 = borders
    const below = viewTop + viewH - r.bottom - GAP - EDGE;
    const above = r.top - viewTop - GAP - EDGE;
    const wanted = Math.min(natural, MAX_HEIGHT);
    const up = below < Math.min(wanted, MIN_BELOW) && above > below;
    const maxHeight = Math.max(120, Math.min(MAX_HEIGHT, up ? above : below));
    // With a search box the height stays the same while typing, so the box does not jump.
    const height = searchable ? Math.min(wanted, maxHeight) : undefined;
    const h = height ?? Math.min(natural, maxHeight);

    const width = Math.min(Math.max(r.width, 192), viewW - EDGE * 2);
    const left = Math.min(Math.max(r.left, viewLeft + EDGE), viewLeft + viewW - EDGE - width);
    const top = up ? r.top - GAP - h : r.bottom + GAP;
    setPos((prev) =>
      prev && prev.top === top && prev.left === left && prev.width === width && prev.maxHeight === maxHeight && prev.height === height && prev.up === up
        ? prev
        : { top, left, width, maxHeight, height, up },
    );
    // Only `searchable` matters: a new query must not move the box.
  }, [searchable]);

  // First placement, before the browser paints the dropdown.
  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const opener = trigger.current;

    // Desktop: focus the search box so typing filters at once. Touch screens: focus the chosen
    // row instead, so the phone keyboard does not pop up and cover the list.
    const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    const raf = requestAnimationFrame(() => {
      const l = list.current;
      const sel = l?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
      if (l && sel) l.scrollTop = sel.offsetTop - l.clientHeight / 2 + sel.offsetHeight / 2;
      if (searchInput.current && !coarse) focusQuietly(searchInput.current);
      else focusQuietly(sel ?? l?.querySelector<HTMLButtonElement>("button:not([disabled])"));
    });

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" || e.key === "Esc") {
        // Close only the dropdown, not the Modal it is in.
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    }
    // Capture, so it runs before the Modal's own Escape handling.
    window.addEventListener("keydown", onKey, true);

    // Follow the field when the page or a modal scrolls, the window resizes or the keyboard opens.
    function onScroll(e: Event) {
      if (panel.current && e.target instanceof Node && panel.current.contains(e.target)) return;
      place();
    }
    const vv = window.visualViewport;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", onScroll, true);
    vv?.addEventListener("resize", place);
    vv?.addEventListener("scroll", place);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", onScroll, true);
      vv?.removeEventListener("resize", place);
      vv?.removeEventListener("scroll", place);
      setQuery("");
      focusQuietly(opener);
    };
  }, [open, place]);

  /** Up / Down / Home / End move between rows; Up from the first row goes back to the search box. */
  function onPanelKey(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === "Tab") {
      e.preventDefault();
      close();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const rows = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? []);
    if (rows.length === 0) return;
    const inSearch = document.activeElement === searchInput.current;
    // Home / End inside the search box move the text cursor, as usual.
    if (inSearch && (e.key === "Home" || e.key === "End")) return;
    e.preventDefault();
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    let next: HTMLElement | undefined;
    if (e.key === "Home") next = rows[0];
    else if (e.key === "End") next = rows[rows.length - 1];
    else if (e.key === "ArrowDown") next = inSearch || i === -1 ? rows[0] : rows[Math.min(i + 1, rows.length - 1)];
    else next = i <= 0 ? (searchInput.current ?? rows[0]) : rows[i - 1];
    focusQuietly(next);
    if (next && next !== searchInput.current) next.scrollIntoView?.({ block: "nearest" });
  }

  const dropdown = (
    <div
      className="select-layer"
      // A click or tap anywhere outside the list closes it, like a normal select. On "click",
      // not on touch / mouse down, so the tap cannot land on whatever is under the list.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault(); // keep focus where it is
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={panel}
        onKeyDown={onPanelKey}
        className={cn(
          "select-dropdown whitespace-normal rounded-lg border border-slate-200 bg-surface text-left text-sm font-normal text-slate-900 shadow-lg ring-1 ring-black/5",
          pos?.up && "select-dropdown-up",
        )}
        style={
          pos
            ? { top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight, height: pos.height }
            : { top: 0, left: 0, visibility: "hidden" }
        }
      >
        {searchable && (
          <div ref={searchBox} className="shrink-0 border-b border-slate-100 p-1.5">
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInput}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (list.current) list.current.scrollTop = 0;
                }}
                onKeyDown={(e) => {
                  // Enter picks the option when the search leaves exactly one.
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (shown.length === 1) pick(shown[0].value);
                  }
                }}
                placeholder={t("Search")}
                aria-label={t("Search")}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                className="block h-9 w-full rounded-md border border-slate-300 bg-slate-50 pl-8 pr-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-surface focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
          </div>
        )}

        <ul ref={list} role="listbox" aria-label={listLabel || undefined} className="select-dropdown-list p-1">
          {shown.map((o) => {
            const selected = o.value === current;
            return (
              <li key={o.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={o.disabled}
                  onClick={() => pick(o.value)}
                  className={cn(
                    "flex min-h-9 w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left outline-none [-webkit-tap-highlight-color:transparent] focus-visible:bg-slate-100",
                    selected ? "bg-blue-50 font-semibold text-blue-700 focus-visible:bg-blue-100" : "text-slate-800 hover:bg-slate-50 active:bg-slate-100",
                    o.disabled && "cursor-default text-slate-400",
                  )}
                >
                  <span className="min-w-0 break-words">{o.label}</span>
                  {selected && <Check aria-hidden className="size-4 shrink-0 text-blue-600" />}
                </button>
              </li>
            );
          })}
          {shown.length === 0 && (
            <li className="px-2.5 py-6 text-center text-sm text-slate-500">{t("Nothing matches “{query}”.", { query: query.trim() })}</li>
          )}
        </ul>
      </div>
    </div>
  );

  return (
    <div className={cn("group relative min-w-0", wrapperClassName)}>
      {/* The real select: submitted with the form and checked by `required`, never seen. */}
      <select
        ref={select}
        tabIndex={-1}
        aria-hidden
        disabled={disabled}
        // Sits under the button so the browser's "Please select an item" bubble points at the field.
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0"
        // A failed `required` check: the browser's bubble shows here; also make the field red.
        onInvalid={(e) => {
          setMissing(true);
          props.onInvalid?.(e);
        }}
        {...props}
      >
        {children}
      </select>
      <button
        ref={trigger}
        type="button"
        id={id}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          // Like a native select: Up / Down open the list.
          if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !open) {
            e.preventDefault();
            show();
          }
        }}
        className={cn(
          "flex h-10 w-full min-w-0 items-center rounded-lg border bg-surface pl-3 pr-9 text-left text-sm text-slate-900 outline-none transition [-webkit-tap-highlight-color:transparent]",
          "focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500",
          invalid || missing ? "border-red-400" : open ? "border-blue-500" : "border-slate-300",
          open && "ring-2 ring-blue-500/30",
          className,
        )}
      >
        <span className={cn("block min-w-0 truncate", isPlaceholder && "text-slate-400")}>{chosen?.label ?? ""}</span>
      </button>
      <ChevronDown
        aria-hidden
        className={cn(
          "pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 transition group-focus-within:text-blue-600",
          open && "rotate-180 text-blue-600",
        )}
      />
      {open && createPortal(dropdown, document.body)}
    </div>
  );
});
