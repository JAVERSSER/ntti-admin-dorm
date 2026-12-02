import "server-only";
import { createClient } from "@/lib/supabase/server";
import { closedDaysToday, MONTHS, monthOptions, KEPT_MONTHS } from "@/lib/format";
import { PAYMENT_RETENTION_MONTHS } from "@/lib/cleanup";
import { currentPayMonth, parseDefault, parsePeriods, shiftMonth } from "@/lib/payment-periods";

/**
 * "This month" on the admin pages (Overview, Payments, Residents, Expenses): the payment month
 * residents are in today, from Settings → Payment schedule, the same as on the payment form.
 * Each month is its calendar month, so this is normally today's month; during the extra days
 * after a month ends it is still that month (with 3 extra days, 1–3 January is December).
 * Falls back to the calendar month if the settings cannot be read.
 */
export async function getPayMonth(): Promise<string> {
  const today = closedDaysToday();
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle();
  if (error) return today.slice(0, 7);
  return currentPayMonth(today, parsePeriods(data?.payment_periods), parseDefault(data?.payment_default));
}

/**
 * The month of the oldest payment ("YYYY-MM"), or null when there are none (or on error).
 * Pass it to payPageMonths so every month that has payments is offered.
 */
export async function getFirstPaymentMonth(): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("payment_submissions").select("for_month").order("for_month", { ascending: true }).limit(1).maybeSingle();
  if (error || !data?.for_month) return null;
  return String(data.for_month).slice(0, 7);
}

/**
 * The months the Overview, Payments and Residents pages offer, newest first: the month
 * after the payment month (students may already pay for it), the payment month, and every
 * month back to the oldest payment (firstMonth), at least KEPT_MONTHS calendar months and
 * at most PAYMENT_RETENTION_MONTHS (older payments are deleted automatically).
 */
export function payPageMonths(payMonth: string, firstMonth: string | null = null): { value: string; label: string }[] {
  const all = monthOptions(PAYMENT_RETENTION_MONTHS).map((m) => m.value); // newest first
  const minimum = new Set(monthOptions(KEPT_MONTHS).map((m) => m.value));
  const values = new Set([shiftMonth(payMonth, 1), payMonth, ...all.filter((v) => minimum.has(v) || (firstMonth != null && v >= firstMonth))]);
  return [...values]
    .sort((a, b) => b.localeCompare(a))
    .map((v) => ({ value: v, label: `${MONTHS[Number(v.slice(5)) - 1]} ${v.slice(0, 4)}` }));
}

/**
 * Months the month picker allows on Payments and Residents (YYYY-MM): from the oldest month
 * still kept (PAYMENT_RETENTION_MONTHS) to the month after the payment month. A month with
 * no payments can be picked; it just shows nobody paid.
 */
export function pickableMonths(payMonth: string): { min: string; max: string } {
  return { min: monthOptions(PAYMENT_RETENTION_MONTHS).at(-1)!.value, max: shiftMonth(payMonth, 1) };
}

/** Is `value` a YYYY-MM month the picker allows? */
export function isPickableMonth(value: string, payMonth: string): boolean {
  const { min, max } = pickableMonths(payMonth);
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value >= min && value <= max;
}
