"use client";

import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type InputEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "./cn";
import { useT } from "@/i18n/client";

const control =
  "block w-full rounded-lg border bg-surface px-3 text-sm text-slate-900 placeholder:text-slate-400 " +
  "focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-500";

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  error?: string | string[];
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const t = useT();
  const raw = Array.isArray(error) ? error[0] : error;
  // Validation messages come from the server in English.
  const message = raw ? t(raw) : raw;
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </label>
      {children}
      {message ? (
        <p className="text-xs text-red-600" role="alert">{message}</p>
      ) : hint ? (
        <p className="text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...props }, ref) {
    return (
      <input
        ref={ref}
        className={cn(control, "h-10", invalid ? "border-red-400" : "border-slate-300", className)}
        aria-invalid={invalid || undefined}
        {...props}
      />
    );
  },
);

/** A native select (keeps the phone's own picker) with a custom chevron. Size it with wrapperClassName. */
export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean; wrapperClassName?: string }
>(
  function Select({ className, invalid, wrapperClassName, children, ...props }, ref) {
    return (
      <div className={cn("group relative min-w-0", wrapperClassName)}>
        <select
          ref={ref}
          className={cn(
            control,
            "h-10 cursor-pointer appearance-none truncate pr-9 [&>option]:bg-surface [&>option]:text-slate-900",
            invalid ? "border-red-400" : "border-slate-300",
            className,
          )}
          aria-invalid={invalid || undefined}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 transition group-focus-within:text-blue-600"
        />
      </div>
    );
  },
);

/** Makes a textarea exactly as tall as its text, so long text goes onto new lines. */
function fitHeight(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
}

/** A textarea that grows with its text (no inner scrollbar). */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function Textarea({ className, invalid, onInput, ...props }, ref) {
    const inner = useRef<HTMLTextAreaElement>(null);
    useImperativeHandle(ref, () => inner.current!);
    useLayoutEffect(() => {
      if (inner.current) fitHeight(inner.current);
    });
    return (
      <textarea
        ref={inner}
        className={cn(control, "resize-none overflow-hidden py-2", invalid ? "border-red-400" : "border-slate-300", className)}
        aria-invalid={invalid || undefined}
        onInput={(e) => {
          fitHeight(e.currentTarget);
          onInput?.(e);
        }}
        {...props}
      />
    );
  },
);

/**
 * Works like a one-line Input, but long text wraps onto new lines and the box grows.
 * Enter still submits the form; pasted line breaks become spaces.
 * Not for inputs that need `list` (suggestions) or a `type` such as email or number.
 */
export const WrapInput = forwardRef<
  HTMLTextAreaElement,
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "rows"> & { invalid?: boolean }
>(function WrapInput({ onKeyDown, onInput, className, ...props }, ref) {
  function keyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    onKeyDown?.(e);
    if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.defaultPrevented) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  }
  function input(e: InputEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    if (/[\r\n]/.test(el.value)) el.value = el.value.replace(/\s*[\r\n]+\s*/g, " ");
    onInput?.(e);
  }
  return <Textarea ref={ref} rows={1} onKeyDown={keyDown} onInput={input} className={cn("min-h-10 leading-6", className)} {...props} />;
});
