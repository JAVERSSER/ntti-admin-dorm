import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, monthRange } from "@/lib/format";
import { getFirstPaymentMonth, getPayMonth, isPickableMonth, payPageMonths, pickableMonths } from "@/lib/pay-month";
import { matchPayments, type SubmissionLite } from "@/lib/match";
import { monthlyFee, paidAmount } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { ErrorNotice } from "@/components/ui/empty-state";
import { MonthSelect } from "../payments/month-select";
import { gradeNames } from "@/lib/grades";
import { degreeNames } from "@/lib/degrees";
import { majorNames } from "@/lib/majors";
import { ResidentFormButton, type ResidentFormOptions } from "./resident-form";
import { UploadButton } from "./upload";
import { ExportPdfButton, ExportUnpaidButton } from "./export-pdf-button";
import { ResidentsBoard, type ResidentRow } from "./residents-board";
import type { DormResident } from "@/lib/types";
import { getT } from "@/i18n/server";

/** The list's names, plus any other value residents already use (e.g. a hidden degree), so the filter can find them. */
function withUsed(list: string[], used: (string | null)[]): string[] {
  const seen = new Set(list.map((v) => v.trim().toLowerCase()));
  const extra = [...new Set(used.filter((v): v is string => !!v?.trim() && !seen.has(v.trim().toLowerCase())))].sort();
  return [...list, ...extra];
}

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

export default async function ResidentsPage({ searchParams }: PageProps<"/residents">) {
  const sp = await searchParams;
  // Every month back to the oldest payment is offered.
  // "This month" from the payment schedule (during a month's extra days, still that month), and the month after it.
  const [payMonth, firstMonth] = await Promise.all([getPayMonth(), getFirstPaymentMonth()]);
  const months = payPageMonths(payMonth, firstMonth);
  const monthParam = isPickableMonth(one(sp.month), payMonth) ? one(sp.month) : payMonth;
  const range = monthRange(monthParam)!;

  const supabase = await createClient();
  const t = await getT();
  const periodLabel = t.date(range.label);
  const [residentsRes, subsRes, roomsRes, schoolsRes, grades, activeGrades, degrees, majors, fee] = await Promise.all([
    supabase.from("dorm_residents").select("*").order("room").order("full_name").limit(2000),
    supabase
      .from("payment_submissions")
      .select("id, room, student_name, status, created_at, amount")
      .eq("for_month", `${monthParam}-01`)
      .limit(5000),
    supabase.from("rooms").select("name, is_active").order("name"),
    supabase.from("institutions").select("code, name, is_active").order("code"),
    gradeNames(supabase),
    gradeNames(supabase, true),
    degreeNames(supabase, true),
    majorNames(supabase, true),
    monthlyFee(supabase),
  ]);

  const all = (residentsRes.data ?? []) as DormResident[];
  const active = all.filter((r) => r.is_active);
  const { result, unmatched } = matchPayments(active, (subsRes.data ?? []) as SubmissionLite[]);

  const boardRows: ResidentRow[] = all.map((r) => {
    const m = r.is_active ? result.get(r.id) : undefined;
    const paid = paidAmount(m?.submission, fee);
    return {
      ...r,
      state: m?.state ?? null,
      submittedAt: m?.submission ? t.date(formatDateTime(m.submission.created_at)) : null,
      sentAsRoom: m?.otherRoom && m.submission ? m.submission.room : null,
      paid,
      remaining: r.is_active && fee ? Math.max(0, fee - paid) : 0,
    };
  });

  const roomNames = [...new Set([...(roomsRes.data ?? []).map((r) => r.name as string), ...all.map((r) => r.room)])].sort();
  const schools = (schoolsRes.data ?? []).map((s) => s.code as string);
  // The add/edit form offers only what is shown (active) on the Rooms, Degrees, Majors, Grades and Schools pages.
  const formOptions: ResidentFormOptions = {
    rooms: (roomsRes.data ?? []).filter((r) => r.is_active).map((r) => r.name as string),
    degrees,
    majors,
    grades: activeGrades,
    schools: (schoolsRes.data ?? [])
      .filter((s) => s.is_active)
      .map((s) => ({ value: s.code as string, label: `${s.code} — ${s.name}` })),
  };
  const error = residentsRes.error ?? subsRes.error;

  return (
    <>
      <PageHeader
        title={t("Residents")}
        back={{ href: `/overview?month=${monthParam}`, label: t("Overview") }}
        description={t("Who has paid for {period}. A resident counts as paid when a screenshot with their name was approved.", { period: periodLabel })}
        actions={
          <div className="flex flex-wrap justify-end gap-2">
            <ExportUnpaidButton month={monthParam} />
            <ExportPdfButton />
            <UploadButton />
            <ResidentFormButton options={formOptions} />
          </div>
        }
      />
      {error && <ErrorNotice message={error.message} />}

      <ResidentsBoard
        rows={boardRows}
        periodLabel={periodLabel}
        fee={fee}
        rooms={roomNames}
        schools={schools}
        grades={grades}
        degrees={withUsed(degrees, all.map((r) => r.degree))}
        majors={withUsed(majors, all.map((r) => r.major))}
        formOptions={formOptions}
        // Keyed: elements built here are rendered next to other children in the board.
        monthSelect={<MonthSelect key="month" value={monthParam} options={months} withAll={false} {...pickableMonths(payMonth)} />}
        notice={
          unmatched.length > 0 && (
            <Card key="unmatched" className="mb-6 p-4">
              <p className="text-sm font-semibold text-slate-900">
                {t(unmatched.length > 1 ? "{n} payments this month did not match any resident" : "{n} payment this month did not match any resident", { n: unmatched.length })}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {t("The name is spelled differently or the person is not on the list. Fix the spelling with Edit, or add them.")}
              </p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {unmatched.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={`/payments?status=${s.status}&month=${monthParam}&q=${encodeURIComponent(s.student_name)}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50"
                    >
                      <span className="font-medium text-slate-900">{s.student_name}</span>
                      <span className="text-slate-500">· {s.room} · {t(s.status === "approved" ? "Approved" : s.status === "rejected" ? "Rejected" : "Pending")}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )
        }
      />
    </>
  );
}
