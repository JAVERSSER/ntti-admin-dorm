import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { closedDaysToday, formatDate, MONTHS } from "@/lib/format";
import { addDays, currentPayMonth, parseDefault, parsePeriods, periodFor, shiftMonth } from "@/lib/payment-periods";
import { monthlyFee } from "@/lib/money";

/** What the Record cash payment form offers. */
export type CashFormOptions = {
  rooms: string[];
  /** Active residents: picking a name fills grade and school. */
  residents: { room: string; name: string; grade: string; institution: string }[];
  /** Active grades in Setup order (Setup → Grades). */
  grades: string[];
  /** Active schools (Setup → Schools): value = code (saved on the payment, like the student form), label = "CODE — Name". */
  schools: { value: string; label: string }[];
  /** Next payment month first, then back 12 months (YYYY-MM), closed months included, with each month's last day to pay. */
  months: { value: string; label: string; closes: string; closesLabel: string }[];
  /** The payment month residents are in today (preselected). */
  payMonth: string;
  /** Monthly fee (USD), prefilled as the amount. */
  fee: number | null;
  /** YYYY-MM-DD (Phnom Penh). */
  today: string;
  /** Earliest day money can be recorded as received. */
  minDate: string;
};

/** How far back a manual payment can be dated (also for months closed long ago). */
export const CASH_BACK_DAYS = 365;

export async function getCashFormOptions(supabase: SupabaseClient): Promise<CashFormOptions> {
  const today = closedDaysToday();
  const [settings, rooms, residents, grades, schools, fee] = await Promise.all([
    supabase.from("app_settings").select("payment_periods, payment_default").eq("id", 1).maybeSingle(),
    supabase.from("rooms").select("name").eq("is_active", true).order("name"),
    supabase.from("dorm_residents").select("room, full_name, grade, institution").eq("is_active", true).order("full_name").limit(5000),
    supabase.from("grades").select("name").eq("is_active", true).order("sort_order").order("name"),
    supabase.from("institutions").select("code, name").eq("is_active", true).order("code"),
    monthlyFee(supabase),
  ]);
  const periods = parsePeriods(settings.data?.payment_periods);
  const def = parseDefault(settings.data?.payment_default);
  const payMonth = currentPayMonth(today, periods, def);
  const months = Array.from({ length: 14 }, (_, i) => shiftMonth(payMonth, 1 - i)).map((v) => {
    const closes = periodFor(v, periods, def).closes;
    return { value: v, label: `${MONTHS[Number(v.slice(5)) - 1]} ${v.slice(0, 4)}`, closes, closesLabel: formatDate(closes) };
  });
  // A resident's school may be saved as its code or its full name: picking them fills the code.
  const schoolCode = new Map<string, string>();
  for (const s of schools.data ?? []) {
    schoolCode.set(String(s.code).toLowerCase(), s.code as string);
    schoolCode.set(String(s.name).toLowerCase(), s.code as string);
  }
  return {
    rooms: (rooms.data ?? []).map((r) => r.name as string),
    residents: (residents.data ?? []).map((r) => ({
      room: r.room as string,
      name: r.full_name as string,
      grade: (r.grade as string | null) ?? "",
      institution: schoolCode.get(String(r.institution ?? "").toLowerCase()) ?? "",
    })),
    grades: (grades.data ?? []).map((g) => g.name as string),
    schools: (schools.data ?? []).map((s) => ({ value: s.code as string, label: `${s.code} — ${s.name}` })),
    months,
    payMonth,
    fee,
    today,
    minDate: addDays(today, -CASH_BACK_DAYS),
  };
}
