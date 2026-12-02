import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { PAYMENT_RETENTION_MONTHS } from "@/lib/cleanup";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { closedDaysToday, formatDateTime, formatMonth } from "@/lib/format";
import { matchPayments, nameKey, type SubmissionLite } from "@/lib/match";
import { currentPayMonth, parseDefault, parsePeriods } from "@/lib/payment-periods";
import { paidAmount } from "@/lib/money";
import { ExcelJS, KHMER_TITLE_FONT, USD, addTable, addTotalRow, styleHeader, xlsxResponse } from "@/lib/xlsx";
import { categoryLabel, addExpenseSheets, addMonthlySummarySheet } from "@/lib/expense-sheets";
import type { Admin, AppSettings, Degree, DormExpense, DormResident, Grade, Institution, Major, PaymentSubmission, Room } from "@/lib/types";

export const runtime = "nodejs";

const PAY_LABEL = { paid: "Paid", pending: "Waiting review", rejected: "Rejected", unpaid: "Not paid" } as const;
const STATUS_LABEL = { approved: "Approved", pending: "Waiting review", rejected: "Rejected" } as const;
const key = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const yesNo = (b: boolean) => (b ? "Active" : "Inactive");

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
  const period = only ? formatMonth(`${only}-01`) : "All months";

  const wb = new ExcelJS.Workbook();
  wb.creator = me.username || me.email;
  wb.created = new Date();

  // ---- Summary -------------------------------------------------------------
  const summary = wb.addWorksheet("Summary");
  summary.columns = [{ width: 26 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
  summary.addRow([`${settings?.dormitory_name ?? "Dormitory"} — Report (${period})`]).font = { name: KHMER_TITLE_FONT, size: 16 };
  summary.addRow([`Exported ${formatDateTime(new Date())} by ${me.username || me.email}`]).font = { italic: true, color: { argb: "FF64748B" } };
  summary.addRow([]);
  const facts: [string, ExcelJS.CellValue][] = [
    ["Monthly fee", fee ?? "Not set"],
    ["Current residents", active.length],
    ["Moved out", residents.length - active.length],
    ["Rooms", (roomsRes.data ?? []).length],
    ["Schools", (schoolsRes.data ?? []).length],
    [only ? `Payments (${period})` : "Payments (all kept months)", payments.length],
    [only ? `Expenses (${period})` : "Expenses (all time)", expenses.length],
  ];
  for (const [label, value] of facts) {
    const row = summary.addRow([label, value]);
    row.getCell(1).font = { bold: true };
    if (label === "Monthly fee" && typeof value === "number") row.getCell(2).numFmt = USD;
  }
  summary.addRow([]);
  const monthHeader = summary.addRow(["Month", "Approved payments", "Collected", "Spent", "Balance", "Paid residents"]);
  styleHeader(monthHeader);
  const firstMonthRow = summary.rowCount + 1;

  const months = [...new Set([...payments.map((p) => p.for_month.slice(0, 7)), ...expenses.map((e) => e.for_month.slice(0, 7))])].sort();
  for (const m of months) {
    const ps = payments.filter((p) => p.for_month.startsWith(m));
    const approved = ps.filter((p) => p.status === "approved");
    const collected = approved.reduce((s, p) => s + paidAmount(p, fee), 0);
    const spent = expenses.filter((e) => e.for_month.startsWith(m)).reduce((s, e) => s + Number(e.amount), 0);
    const r = summary.rowCount + 1;
    const row = summary.addRow([formatMonth(`${m}-01`), approved.length, collected, spent, { formula: `C${r}-D${r}`, result: collected - spent }, new Set(approved.map((p) => nameKey(p.student_name))).size]);
    [3, 4, 5].forEach((c) => (row.getCell(c).numFmt = USD));
  }
  if (months.length) {
    const last = summary.rowCount;
    const row = summary.addRow(["Total", ...["B", "C", "D", "E"].map((c) => ({ formula: `SUM(${c}${firstMonthRow}:${c}${last})` }))]);
    row.font = { bold: true };
    [3, 4, 5].forEach((c) => (row.getCell(c).numFmt = USD));
    row.eachCell((c) => (c.border = { top: { style: "thin" } }));
  }
  summary.addRow([]);
  summary.addRow([`Note: payments older than ${PAYMENT_RETENTION_MONTHS} months are deleted automatically.`]).font = { italic: true, color: { argb: "FF64748B" } };

  // ---- Payments --------------------------------------------------------------
  const pay = addTable(
    wb,
    "Payments",
    [
      { header: "Month", width: 15 }, { header: "Reference", width: 12 }, { header: "Room", width: 10 }, { header: "Student", width: 26 },
      { header: "Grade", width: 10 }, { header: "School", width: 22 }, { header: "Method", width: 13 }, { header: "Status", width: 15 },
      { header: "Collected", width: 12, money: true }, { header: "Submitted", width: 18 }, { header: "Paid at", width: 18 },
      { header: "Reviewed by", width: 16 }, { header: "Reviewed at", width: 18 }, { header: "Admin note", width: 30 },
    ],
    payments.map((p) => [
      formatMonth(p.for_month), p.reference, p.room, p.student_name, p.grade, p.institution,
      p.payway_tran_id ? "ABA PayWay" : "Screenshot", STATUS_LABEL[p.status],
      paidAmount(p, fee),
      formatDateTime(p.created_at), p.paid_at ? formatDateTime(p.paid_at) : "",
      p.reviewed_by ? (adminName.get(p.reviewed_by) ?? "") : "", p.reviewed_at ? formatDateTime(p.reviewed_at) : "", p.admin_note ?? "",
    ]),
  );
  if (payments.length) addTotalRow(pay, 8, [9]);

  // ---- Expenses --------------------------------------------------------------
  const exp = addTable(
    wb,
    "Expenses",
    [{ header: "Month", width: 15 }, { header: "Date", width: 12 }, { header: "Category", width: 22 }, { header: "Expense", width: 34 }, { header: "Name", width: 22 }, { header: "Amount", width: 12, money: true }, { header: "Note", width: 36 }, { header: "Added by", width: 16 }],
    expenses.map((e) => [formatMonth(e.for_month), e.spent_on, categoryLabel(e.category), e.title, e.payee_name ?? "", Number(e.amount), e.note ?? "", e.created_by ? (adminName.get(e.created_by) ?? "") : ""]),
  );
  if (expenses.length) addTotalRow(exp, 5, [6]);
  addExpenseSheets(wb, expenses, { totalSheetName: "Expenses by month", perMonth: false });
  addMonthlySummarySheet(wb, expenses, payments, residents, fee);

  // ---- Residents (with this month's payment status) --------------------------
  const { result } = matchPayments(active, payments.filter((p) => p.for_month.startsWith(month)) as SubmissionLite[]);
  addTable(
    wb,
    "Residents",
    [
      { header: "Room", width: 10 }, { header: "Full name", width: 26 }, { header: "Phone", width: 16 }, { header: "Degree", width: 18 }, { header: "Major", width: 22 },
      { header: "Grade", width: 10 }, { header: "School", width: 22 }, { header: "Status", width: 11 },
      { header: `Payment ${formatMonth(`${month}-01`)}`, width: 18 }, { header: "Note", width: 30 }, { header: "Added", width: 18 },
    ],
    residents.map((r) => [
      r.room, r.full_name, r.phone ?? "", r.degree ?? "", r.major ?? "", r.grade ?? "", r.institution ?? "",
      r.is_active ? "Living here" : "Moved out", r.is_active ? PAY_LABEL[result.get(r.id)?.state ?? "unpaid"] : "",
      r.note ?? "", formatDateTime(r.created_at),
    ]),
  );

  // ---- Lists (with how many current residents use each) ----------------------
  const count = (field: keyof DormResident, ...names: (string | null | undefined)[]) => {
    const keys = new Set(names.map(key).filter(Boolean));
    return active.filter((r) => keys.has(key(r[field] as string | null))).length;
  };

  addTable(
    wb,
    "Rooms",
    [{ header: "Room", width: 14 }, { header: "Phone", width: 16 }, { header: "Status", width: 10 }, { header: "Created", width: 18 }],
    ((roomsRes.data ?? []) as Room[]).map((r) => [r.name, r.phone ?? "", yesNo(r.is_active), formatDateTime(r.created_at)]),
  );
  const listColumns = (label: string) => [{ header: "Order", width: 8 }, { header: label, width: 30 }, { header: "Status", width: 10 }, { header: "Residents", width: 11 }];
  addTable(wb, "Degrees", listColumns("Degree"), ((degreesRes.data ?? []) as Degree[]).map((d) => [d.sort_order, d.name, yesNo(d.is_active), count("degree", d.name)]));
  addTable(wb, "Majors", listColumns("Major"), ((majorsRes.data ?? []) as Major[]).map((d) => [d.sort_order, d.name, yesNo(d.is_active), count("major", d.name)]));
  addTable(wb, "Grades", listColumns("Grade"), ((gradesRes.data ?? []) as Grade[]).map((d) => [d.sort_order, d.name, yesNo(d.is_active), count("grade", d.name)]));
  addTable(
    wb,
    "Schools",
    [{ header: "Code", width: 12 }, { header: "School", width: 40 }, { header: "Status", width: 10 }, { header: "Residents", width: 11 }],
    ((schoolsRes.data ?? []) as Institution[]).map((s) => [s.code, s.name, yesNo(s.is_active), count("institution", s.code, s.name)]),
  );

  // ---- Settings (no passwords: they are stored encrypted) --------------------
  const set = addTable(
    wb,
    "Settings",
    [{ header: "Username", width: 18 }, { header: "Email", width: 30 }, { header: "Role", width: 14 }, { header: "Status", width: 10 }, { header: "Since", width: 18 }],
    admins.map((a) => [a.username ?? "", a.email, a.role === "super_admin" ? "Super admin" : "Admin", yesNo(a.is_active), formatDateTime(a.created_at)]),
  );
  set.spliceRows(1, 0, ["Dormitory", settings?.dormitory_name ?? ""], ["Monthly fee", fee ?? "Not set"], ["Last changed", settings ? formatDateTime(settings.updated_at) : ""], [], ["Administrators"]);
  [1, 2, 3, 5].forEach((r) => (set.getRow(r).getCell(1).font = { bold: true }));
  if (fee) set.getRow(2).getCell(2).numFmt = USD;
  styleHeader(set.getRow(6));
  set.views = [];
  set.autoFilter = undefined;

  return xlsxResponse(wb, only ? `dormpay-report-${only}.xlsx` : `dormpay-report-all-${month}.xlsx`);
}
