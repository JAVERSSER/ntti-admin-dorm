import type { SupabaseClient } from "@supabase/supabase-js";
import type { SubmissionStatus } from "./types";

/** The monthly fee set in Settings, or null when it is not set. */
export async function monthlyFee(supabase: SupabaseClient): Promise<number | null> {
  const { data } = await supabase.from("app_settings").select("monthly_fee_usd").eq("id", 1).maybeSingle();
  const fee = Number(data?.monthly_fee_usd);
  return Number.isFinite(fee) && fee > 0 ? fee : null;
}

/**
 * Money a payment brought in: only approved payments count. PayWay payments carry their
 * amount; an approved screenshot has none, so it counts as one full monthly fee.
 */
export function paidAmount(s: { status: SubmissionStatus; amount?: number | string | null } | null | undefined, fee: number | null): number {
  if (!s || s.status !== "approved") return 0;
  const amount = Number(s.amount);
  return s.amount != null && Number.isFinite(amount) ? amount : (fee ?? 0);
}

export function formatUsd(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
