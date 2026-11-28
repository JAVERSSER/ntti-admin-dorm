"use client";

import { useState } from "react";
import { Input, Select } from "./field";
import { useT } from "@/i18n/client";

const OTHER = "__other__";

export type Choice = string | { value: string; label: string };

/**
 * Pick a value from a list, or choose "Type another…" to enter one by hand.
 * Submits a single form field called `name` either way.
 */
export function SelectOrType({
  id,
  name,
  options,
  defaultValue = "",
  maxLength,
  placeholder,
  typePlaceholder,
  invalid,
  required,
}: {
  id: string;
  name: string;
  options: Choice[];
  defaultValue?: string;
  maxLength?: number;
  placeholder?: string;
  typePlaceholder?: string;
  invalid?: boolean;
  required?: boolean;
}) {
  const t = useT();
  const list = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  const startsCustom = defaultValue !== "" && !list.some((o) => o.value === defaultValue);
  const [choice, setChoice] = useState(startsCustom ? OTHER : defaultValue);
  const [typed, setTyped] = useState(startsCustom ? defaultValue : "");
  const custom = choice === OTHER;

  return (
    <div className="space-y-2">
      <Select
        id={id}
        value={choice}
        invalid={invalid && !custom}
        onChange={(e) => setChoice(e.target.value)}
        name={custom ? undefined : name}
        required={required}
      >
        <option value="">{placeholder ?? t("— None —")}</option>
        {list.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
        <option value={OTHER}>{t("Type another…")}</option>
      </Select>
      {custom && (
        <Input
          name={name}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={typePlaceholder ?? t("Type a name")}
          maxLength={maxLength}
          invalid={invalid}
          required={required}
          aria-label={typePlaceholder ?? t("Type a name")}
          autoFocus
        />
      )}
    </div>
  );
}
