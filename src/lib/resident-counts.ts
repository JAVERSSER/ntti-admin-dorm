import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

type ResidentField = "room" | "degree" | "major" | "grade" | "institution";

/**
 * Current (active) residents per value of one resident field, for the "Total residents" column on Setup.
 * Values are matched without regard to case or surrounding spaces; read the result with `count(name)`.
 */
export async function residentCounts(supabase: SupabaseClient, field: ResidentField) {
  const { data } = await supabase.from("dorm_residents").select(field).eq("is_active", true).limit(5000);
  const key = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
  const counts = new Map<string, number>();
  for (const r of (data ?? []) as Record<string, string | null>[]) {
    const k = key(r[field]);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return (name: string) => counts.get(key(name)) ?? 0;
}
