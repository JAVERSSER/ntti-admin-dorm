import { EXPENSE_CATEGORIES } from "@/lib/validation";
import { km } from "@/i18n/km";
import type { T } from "@/i18n/core";

/**
 * Expense categories: the built-in ones (stored by key, e.g. "security", shown translated)
 * plus any the admin typed in by hand (stored and shown as typed). A typed category is
 * offered again once an expense uses it, and goes away when no expense uses it any more.
 */

const BUILTIN = new Map<string, string>(EXPENSE_CATEGORIES.map((c) => [c.value, c.label]));

/** English label of a category: the built-in label, or the typed text itself. */
export function categoryLabel(value: string): string {
  return BUILTIN.get(value) ?? value;
}

export function isBuiltinCategory(value: string): boolean {
  return BUILTIN.has(value);
}

/** A category as shown in the admin language: built-in ones translated, typed ones as typed. */
export function categoryText(t: T, value: string): string {
  return isBuiltinCategory(value) ? t(categoryLabel(value)) : value;
}

/**
 * Every category to offer: the built-in ones, then the typed ones in A–Z order, with "Other" last.
 * `used` = the categories found on saved expenses.
 */
export function categoryValues(used: Iterable<string>): string[] {
  const seen = new Set<string>();
  const custom: string[] = [];
  for (const c of used) {
    if (!c || BUILTIN.has(c) || seen.has(c.toLowerCase())) continue;
    seen.add(c.toLowerCase());
    custom.push(c);
  }
  custom.sort((a, b) => a.localeCompare(b));
  const builtin = EXPENSE_CATEGORIES.map((c) => c.value as string);
  return [...builtin.filter((v) => v !== "other"), ...custom, "other"];
}

/** A typed category that is really a built-in one (its key, or its English or Khmer label) becomes that key. */
export function normalizeCategory(input: string): string {
  const text = input.trim().replace(/\s+/g, " ");
  const lower = text.toLowerCase();
  for (const c of EXPENSE_CATEGORIES) {
    if (lower === c.value || lower === c.label.toLowerCase() || text === km[c.label]) return c.value;
  }
  return text;
}
