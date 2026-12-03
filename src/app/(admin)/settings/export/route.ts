import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { PAYMENT_RETENTION_MONTHS } from "@/lib/cleanup";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { closedDaysToday, formatDateTime, formatMonth } from "@/lib/format";
import { matchPayments, nameKey, type SubmissionLite } from "@/lib/match";
import { currentPayMonth, parseDefault, parsePeriods } from "@/lib/payment-periods";
import { paidAmount } from "@/lib/money";
import { ExcelJS, KHMER_TITLE_FONT, USD, addTable, addTotalRow, styleHeader, xlsxResponse } from "@/lib/xlsx";
import { categoryText } from "@/lib/expense-categories";
import { addExpenseSheets, addMonthlySummarySheet } from "@/lib/expense-sheets";
import type { Admin, AppSettings, Degree, DormExpense, DormResident, Grade, Institution, Major, PaymentSubmission, Room } from "@/lib/types";

export const runtime = "nodejs";

const PAY_LABEL = { paid: "Paid", pending: "Waiting for review", rejected: "Rejected", unpaid: "Unpaid" } as const;
const STATUS_LABEL = { approved: "Approved", pending: "Waiting for review", rejected: "Rejected" } as const;
const key = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const yesNo = (b: boolean) => (b ? "Active" : "Inactive");
// Every text below is an English key, shown in the admin's language through t() (Khmer or English).

/**
 * Full report of the whole system as one Excel workbook, one sheet per section of the admin app:
 * Summary, Payments, Expenses (+ by month, + monthly summary), Residents, Rooms, Degrees, Majors, Grades, Schools, Settings.
 */
export async function GET(request: Request) {
  const me = await getCurrentAdmin();
  if (!me) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // ?month=YYYY-MM limits payments and expenses to that month; missing or "all" = every month.
  const monthParam = new URL(request.url).searchParams.get("month") ?? "all";
  const only = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? monthParam : null;

  const supabase = await createClient();
  const [settingsRes, paymentsRes, expensesRes, residentsRes, roomsRes, degreesRes, majorsRes, gradesRes, schoolsRes, adminsRes] = await Promise.all([
    supabase.from("app_settings").select("*").eq("id", 1).maybeSingle(),
    fetchAll<PaymentSubmission>(() => {
      const q = supabase.from("payment_submissions").select("*");
      return (only ? q.eq("for_month", `${only}-01`) : q).order("for_month").order("created_at").order("id");
    }),
    fetchAll<DormExpense>(() => {
      const q = supabase.from("dorm_expenses").select("*");
      return (only ? q.eq("for_month", `${only}-01`) : q).order("for_month").order("spent_on").order("created_at").order("id");
    }),
    fetchAll<DormResident>(() => supabase.from("dorm_residents").select("*").order("room").order("full_name").order("id")),
    supabase.from("rooms").select("*").order("name"),
    supabase.from("degrees").select("*").order("sort_order").order("name"),
    supabase.from("majors").select("*").order("sort_order").order("name"),
    supabase.from("grades").select("*").order("sort_order").order("name"),
    supabase.from("institutions").select("*").order("code"),
    supabase.from("admins").select("*").order("created_at"),
  ]);
  const error = [settingsRes, paymentsRes, expensesRes, residentsRes, roomsRes, degreesRes, majorsRes, gradesRes, schoolsRes, adminsRes].find((r) => r.error)?.error;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const settings = settingsRes.data as AppSettings | null;
  const fee = Number(settings?.monthly_fee_usd) > 0 ? Number(settings!.monthly_fee_usd) : null;
  const payments = (paymentsRes.data ?? []) as PaymentSubmission[];
  const expenses = (expensesRes.data ?? []) as DormExpense[];
  const residents = (residentsRes.data ?? []) as DormResident[];
  const active = residents.filter((r) => r.is_active);
  const admins = (adminsRes.data ?? []) as Admin[];
  const adminName = new Map(admins.map((a) => [a.id, a.username || a.email]));
  // "This month" = the payment month from Settings → Payment schedule, like the other admin pages
  // (during extra days after a month ends it is still that month).
  const month = only ?? currentPayMonth(closedDaysToday(), parsePeriods(settings?.payment_periods), parseDefault(settings?.payment_default));
  const t = await getT();
  const monthText = (v: string) => t.date(formatMonth(v));
  const when = (v: string | Date) => t.date(formatDateTime(v));
  const period = only ? monthText(`${only}-01`) : t("All months");

  const wb = new ExcelJS.Workbook();
  wb.creator = me.username || me.email;
  wb.created = new Date();

  // ---- Summary -------------------------------------------------------------
  const summary = wb.addWorksheet(t("Summary"));
  summary.columns = [{ width: 26 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
  summary.addRow([t("{name} — Report ({period})", { name: settings?.dormitory_name ?? t("Dormitory"), period })]).font = { name: KHMER_TITLE_FONT, size: 16 };
  summary.addRow([t("Exported {date} by {name}", { date: when(new Date()), name: me.username || me.email })]).font = { italic: true, color: { argb: "FF64748B" } };
  summary.addRow([]);
  const facts: [string, ExcelJS.CellValue][] = [
    [t("Monthly fee"), fee ?? t("Not set")],
    [t("Current residents"), active.length],
    [t("Moved out"), residents.length - active.length],
    [t("Rooms"), (roomsRes.data ?? []).length],
    [t("Schools"), (schoolsRes.data ?? []).length],
    [only ? t("Payments ({period})", { period }) : t("Payments (all kept months)"), payments.length],
    [only ? t("Expenses ({period})", { period }) : t("Expenses (all time)"), expenses.length],
  ];
  for (const [i, [label, value]] of facts.entries()) {
    const row = summary.addRow([label, value]);
    row.getCell(1).font = { bold: true };
    if (i === 0 && typeof value === "number") row.getCell(2).numFmt = USD; // the monthly fee
  }
  summary.addRow([]);
  const monthHeader = summary.addRow([t("Month"), t("Approved payments"), t("Received"), t("Expenses"), t("Balance"), t("Paid residents")]);
  styleHeader(monthHeader);
  const firstMonthRow = summary.rowCount + 1;

  const months = [...new Set([...payments.map((p) => p.for_month.slice(0, 7)), ...expenses.map((e) => e.for_month.slice(0, 7))])].sort();
  for (const m of months) {
    const ps = payments.filter((p) => p.for_month.startsWith(m));
    const approved = ps.filter((p) => p.status === "approved");
    const collected = approved.reduce((s, p) => s + paidAmount(p, fee), 0);
    const spent = expenses.filter((e) => e.for_month.startsWith(m)).reduce((s, e) => s + Number(e.amount), 0);
    const r = summary.rowCount + 1;
    const row = summary.addRow([monthText(`${m}-01`), approved.length, collected, spent, { formula: `C${r}-D${r}`, result: collected - spent }, new Set(approved.map((p) => nameKey(p.student_name))).size]);
    [3, 4, 5].forEach((c) => (row.getCell(c).numFmt = USD));
  }
  if (months.length) {
    const last = summary.rowCount;
    const row = summary.addRow([t("Total"), ...["B", "C", "D", "E"].map((c) => ({ formula: `SUM(${c}${firstMonthRow}:${c}${last})` }))]);
    row.font = { bold: true };
    [3, 4, 5].forEach((c) => (row.getCell(c).numFmt = USD));
    row.eachCell((c) => (c.border = { top: { style: "thin" } }));
  }
  summary.addRow([]);
  summary.addRow([t("Note: payments older than {n} months are deleted automatically.", { n: PAYMENT_RETENTION_MONTHS })]).font = { italic: true, color: { argb: "FF64748B" } };

  // ---- Payments --------------------------------------------------------------
  const pay = addTable(
    wb,
    t("Payments"),
    [
      { header: t("Month"), width: 15 }, { header: t("Reference"), width: 12 }, { header: t("Room"), width: 10 }, { header: t("Resident"), width: 26 },
      { header: t("Grade"), width: 10 }, { header: t("School"), width: 22 }, { header: t("Method"), width: 13 }, { header: t("Status"), width: 15 },
      { header: t("Received"), width: 12, money: true }, { header: t("Submitted"), width: 18 }, { header: t("Paid at"), width: 18 },
      { header: t("Reviewed by"), width: 16 }, { header: t("Reviewed at"), width: 18 }, { header: t("Admin note"), width: 30 },
    ],
    payments.map((p) => [
      monthText(p.for_month), p.reference, p.room, p.student_name, p.grade, p.institution,
      p.payway_tran_id ? "ABA PayWay" : t("Screenshot"), t(STATUS_LABEL[p.status]),
      paidAmount(p, fee),
      when(p.created_at), p.paid_at ? when(p.paid_at) : "",
      p.reviewed_by ? (adminName.get(p.reviewed_by) ?? "") : "", p.reviewed_at ? when(p.reviewed_at) : "", p.admin_note ?? "",
    ]),
  );
  if (payments.length) addTotalRow(pay, 8, [9], t("Total"));

  // ---- Expenses --------------------------------------------------------------
  const exp = addTable(
    wb,
    t("Expenses"),
    [{ header: t("Month"), width: 15 }, { header: t("Date"), width: 12 }, { header: t("Category"), width: 22 }, { header: t("Expense"), width: 34 }, { header: t("Name"), width: 22 }, { header: t("Amount"), width: 12, money: true }, { header: t("Note"), width: 36 }, { header: t("Added by"), width: 16 }],
    expenses.map((e) => [monthText(e.for_month), e.spent_on, categoryText(t, e.category), e.title, e.payee_name ?? "", Number(e.amount), e.note ?? "", e.created_by ? (adminName.get(e.created_by) ?? "") : ""]),
  );
  if (expenses.length) addTotalRow(exp, 5, [6], t("Total"));
  addExpenseSheets(wb, expenses, t, { totalSheetName: "Expenses by month", perMonth: false });
  addMonthlySummarySheet(wb, expenses, payments, residents, fee, t);

  // ---- Residents (with this month's payment status) --------------------------
  const { result } = matchPayments(active, payments.filter((p) => p.for_month.startsWith(month)) as SubmissionLite[]);
  addTable(
    wb,
    t("Residents"),
    [
      { header: t("Room"), width: 10 }, { header: t("Full name"), width: 26 }, { header: t("Phone"), width: 16 }, { header: t("Degree"), width: 18 }, { header: t("Major"), width: 22 },
      { header: t("Grade"), width: 10 }, { header: t("School"), width: 22 }, { header: t("Status"), width: 11 },
      { header: t("Payment {month}", { month: monthText(`${month}-01`) }), width: 18 }, { header: t("Note"), width: 30 }, { header: t("Added"), width: 18 },
    ],
    residents.map((r) => [
      r.room, r.full_name, r.phone ?? "", r.degree ?? "", r.major ?? "", r.grade ?? "", r.institution ?? "",
      t(r.is_active ? "Living here" : "Moved out"), r.is_active ? t(PAY_LABEL[result.get(r.id)?.state ?? "unpaid"]) : "",
      r.note ?? "", when(r.created_at),
    ]),
  );

  // ---- Lists (with how many current residents use each) ----------------------
  const count = (field: keyof DormResident, ...names: (string | null | undefined)[]) => {
    const keys = new Set(names.map(key).filter(Boolean));
    return active.filter((r) => keys.has(key(r[field] as string | null))).length;
  };

  addTable(
    wb,
    t("Rooms"),
    [{ header: t("Room"), width: 14 }, { header: t("Phone"), width: 16 }, { header: t("Status"), width: 10 }, { header: t("Created"), width: 18 }],
    ((roomsRes.data ?? []) as Room[]).map((r) => [r.name, r.phone ?? "", t(yesNo(r.is_active)), when(r.created_at)]),
  );
  const listColumns = (label: string) => [{ header: t("Order"), width: 8 }, { header: t(label), width: 30 }, { header: t("Status"), width: 10 }, { header: t("Residents"), width: 11 }];
  addTable(wb, t("Degrees"), listColumns("Degree"), ((degreesRes.data ?? []) as Degree[]).map((d) => [d.sort_order, d.name, t(yesNo(d.is_active)), count("degree", d.name)]));
  addTable(wb, t("Majors"), listColumns("Major"), ((majorsRes.data ?? []) as Major[]).map((d) => [d.sort_order, d.name, t(yesNo(d.is_active)), count("major", d.name)]));
  addTable(wb, t("Grades"), listColumns("Grade"), ((gradesRes.data ?? []) as Grade[]).map((d) => [d.sort_order, d.name, t(yesNo(d.is_active)), count("grade", d.name)]));
  addTable(
    wb,
    t("Schools"),
    [{ header: t("Code"), width: 12 }, { header: t("School"), width: 40 }, { header: t("Status"), width: 10 }, { header: t("Residents"), width: 11 }],
    ((schoolsRes.data ?? []) as Institution[]).map((s) => [s.code, s.name, t(yesNo(s.is_active)), count("institution", s.code, s.name)]),
  );

  // ---- Settings (no passwords: they are stored encrypted) --------------------
  const set = addTable(
    wb,
    t("Settings"),
    [{ header: t("Username"), width: 18 }, { header: t("Email"), width: 30 }, { header: t("Role"), width: 14 }, { header: t("Status"), width: 10 }, { header: t("Since"), width: 18 }],
    admins.map((a) => [a.username ?? "", a.email, t(a.role === "super_admin" ? "Super admin" : "Admin"), t(yesNo(a.is_active)), when(a.created_at)]),
  );
  set.spliceRows(1, 0, [t("Dormitory"), settings?.dormitory_name ?? ""], [t("Monthly fee"), fee ?? t("Not set")], [t("Last changed"), settings ? when(settings.updated_at) : ""], [], [t("Administrators")]);
  [1, 2, 3, 5].forEach((r) => (set.getRow(r).getCell(1).font = { bold: true }));
  if (fee) set.getRow(2).getCell(2).numFmt = USD;
  styleHeader(set.getRow(6));
  set.views = [];
  set.autoFilter = undefined;

  return xlsxResponse(wb, only ? `dormpay-report-${only}.xlsx` : `dormpay-report-all-${month}.xlsx`);
}
