import { Fragment } from "react";
import { Trash2, UserCheck, UserX } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { closedDaysToday, formatDateTime, monthOptions } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SortableTable } from "@/components/ui/sortable-table";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { ErrorNotice } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { ClosedMessageForm, DefaultScheduleForm, EditAdminButton, ExportReportForm, MonthlyFeeForm, NewAdminButton, ComingMonths, ScheduleHistory, type HistoryEntry } from "./forms";
import { COMING_MONTHS, currentPayMonth, monthName, openMonths, parseDefault, parsePeriods, scheduleWarnings, shiftMonth, upcomingWindows } from "@/lib/payment-periods";
import { deleteAdmin, setAdminActive } from "./actions";
import type { Admin, AppSettings } from "@/lib/types";
import { getT } from "@/i18n/server";


export default async function SettingsPage() {
  const supabase = await createClient();
  const t = await getT();
  const [me, { data: settings, error }, { data: admins }, { data: history, error: historyError }] = await Promise.all([
    requireAdmin(),
    supabase.from("app_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("admins").select("*").order("created_at"),
    // Every schedule change (kept for good); empty until its migration has run.
    supabase.from("payment_schedule_history").select("id, action, month, opens, closes, rule, admin_id, created_at").order("created_at", { ascending: false }).limit(100),
  ]);
  const isSuper = me.role === "super_admin";
  const fee = (settings as AppSettings | null)?.monthly_fee_usd;
  const monthlyFee = fee == null ? null : Number(fee);
  const today = closedDaysToday();

  // Payment schedule: a default schedule for every month, and this/next month's own dates.
  const rawDefault = (settings as AppSettings | null)?.payment_default;
  const def = parseDefault(rawDefault);
  const periods = parsePeriods((settings as AppSettings | null)?.payment_periods);
  // "This month" is the payment month residents are in now, which follows the schedule
  // (with "3rd → 3rd of the next month", 1 December is still November).
  const payMonth = currentPayMonth(today, periods, def);
  // The admin's own schedules (each replaces the default for one month), oldest first.
  const scheduleItems = periods.map((p) => ({ month: p.month, opens: p.opens, closes: p.closes, note: p.note ?? null }));
  const payableNow = openMonths(today, periods, def);
  const openToday = payableNow.length > 0;
  // Any days no month can be paid over the next 6 payment months (from the month before,
  // so a gap leading into this month shows too): flagged on the "Payments today" tile.
  const adminName = new Map(((admins ?? []) as Admin[]).map((a) => [a.id, a.username ?? a.email]));
  const historyRows: HistoryEntry[] = ((history ?? []) as (Omit<HistoryEntry, "admin" | "at"> & { admin_id: string | null; created_at: string })[]).map((h) => ({
    id: h.id,
    action: h.action,
    month: h.month,
    opens: h.opens,
    closes: h.closes,
    rule: h.rule,
    admin: h.admin_id ? (adminName.get(h.admin_id) ?? null) : null,
    at: formatDateTime(h.created_at),
  }));
  const warnings = scheduleWarnings(upcomingWindows(shiftMonth(payMonth, -1), 7, periods, def));

  return (
    <>
      <PageHeader title={t("Settings")} description={t("Monthly fee and administrator access.")} />
      {error && <ErrorNotice message={error.message} />}

      {/* At a glance: what residents see today. */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">{t("Monthly fee")}</p>
          <p className={`mt-1 text-xl font-bold ${monthlyFee ? "text-slate-900" : "text-amber-700 dark:text-amber-400"}`}>{monthlyFee ? `$${monthlyFee.toFixed(2)}` : t("Not set")}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">{t("Payments today")}</p>
          <p className={`mt-1 text-xl font-bold ${openToday ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{openToday ? t("Open") : t("Closed")}</p>
          {openToday && <p className="mt-0.5 text-xs text-slate-500">{t("For: {months}", { months: payableNow.map((m) => t.date(monthName(m))).join(", ") })}</p>}
          {warnings.length > 0 && <p className="mt-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">{t("Schedule needs checking")}</p>}
        </div>
      </div>

      <Card id="payment">
        <CardHeader
          title={t("Payment")}
          description={t("Residents pay with a one-time ABA PayWay KHQR for this amount. Payments are confirmed automatically and show as approved.")}
        />
        <CardBody className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <div className="flex w-full shrink-0 flex-col items-center justify-center rounded-lg bg-slate-50 p-6 sm:w-56">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t("Current fee")}</p>
            <p className="mt-1 text-3xl font-bold text-slate-900">{monthlyFee ? `$${monthlyFee.toFixed(2)}` : t("Not set")}</p>
            {!monthlyFee && <p className="mt-2 text-center text-xs text-amber-700 dark:text-amber-400">{t("Residents cannot pay until a fee is set.")}</p>}
          </div>
          <div className="w-full sm:max-w-sm">
            <MonthlyFeeForm fee={monthlyFee} />
          </div>
        </CardBody>
      </Card>

      <Card id="schedule" className="mt-6">
        <CardHeader
          title={t("Payment schedule")}
          description={t("Choose when residents can start paying for a month and the last day they can pay. Every month follows the default schedule unless you give it its own dates.")}
        />
        <CardBody>
          <div className="space-y-6">
            <DefaultScheduleForm key={JSON.stringify(rawDefault ?? null)} value={def} builtIn={rawDefault == null} exampleMonth={payMonth} periods={periods} />
            {historyError && (
              <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:text-amber-400">
                {t("Schedule changes are saved, but their history is not kept yet. Run the migration 20261201500000_payment_schedule_history.sql in Supabase to keep it.")}
              </p>
            )}
            <ComingMonths windows={upcomingWindows(payMonth, COMING_MONTHS, periods, def)} warnings={warnings} today={today} items={scheduleItems} def={def} />
            <ClosedMessageForm
              key={(settings as AppSettings | null)?.payment_closed_message ?? ""}
              saved={(settings as AppSettings | null)?.payment_closed_message?.trim() || null}
            />
            <ScheduleHistory rows={historyRows} />
          </div>
        </CardBody>
      </Card>

      <Card className="mt-6">
        <CardHeader
          title={t("Export report")}
          description={t("Download one Excel file with payments, expenses, residents and a monthly summary.")}
          actions={<ExportReportForm months={monthOptions(24)} />}
        />
      </Card>

      <Card className="mt-6">
        <CardHeader
          title={t("Administrators")}
          description={t(isSuper ? "Only administrators can sign in." : "Only super administrators can manage this list.")}
          actions={isSuper && <NewAdminButton />}
        />
        <SortableTable
          columns={[
            { label: t("Username"), sortable: true, cellClassName: "font-medium text-slate-900" },
            { label: t("Email"), sortable: true },
            { label: t("Password"), width: "7.5rem" },
            { label: t("Role"), sortable: true, width: "9rem" },
            { label: t("Status"), sortable: true, width: "7rem" },
            { label: t("Since"), sortable: true, width: "10.5rem" },
            // Three 2rem icon buttons + 2 gaps + cell padding = 8.5rem.
            ...(isSuper ? [{ label: t("Actions"), width: "8.5rem", noClip: true, className: "text-right" }] : []),
          ]}
          rows={((admins ?? []) as Admin[]).map((a) => ({
            key: a.id,
            values: [a.username, a.email, null, a.role === "super_admin" ? 0 : 1, a.is_active, a.created_at],
            cells: [
              <Fragment key="u">{a.username ?? "—"}{a.id === me.id && <span className="ml-2 text-xs text-slate-400">{t("(you)")}</span>}</Fragment>,
              a.email,
              <span key="p" className="font-mono tracking-widest text-slate-400" title={t("Passwords are stored encrypted and cannot be shown. Use Edit to set a new one.")}>••••••••</span>,
              a.role === "super_admin" ? <Badge key="r" tone="purple">{t("Super admin")}</Badge> : <Badge key="r" tone="blue">{t("Admin")}</Badge>,
              <StatusBadge key="s" status={a.is_active ? "active" : "inactive"} />,
              t.date(formatDateTime(a.created_at)),
              ...(isSuper
                ? [
                    <div key="a" className="flex items-center justify-end gap-1">
                      <EditAdminButton admin={a} isSelf={a.id === me.id} />
                      {a.id !== me.id && (
                        <ConfirmAction
                          action={setAdminActive.bind(null, a.id, !a.is_active)}
                          title={t(a.is_active ? "Deactivate {name}?" : "Activate {name}?", { name: a.username })}
                          confirmLabel={t(a.is_active ? "Deactivate" : "Activate")}
                          confirmVariant={a.is_active ? "danger" : "primary"}
                          variant="ghost"
                          size="icon"
                          label={t(a.is_active ? "Deactivate" : "Activate")}
                        >
                          {a.is_active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                        </ConfirmAction>
                      )}
                      {a.id !== me.id && (
                        <ConfirmAction
                          action={deleteAdmin.bind(null, a.id)}
                          title={t("Remove {name}?", { name: a.username })}
                          description={t("This permanently deletes their account and sign-in. Payments they reviewed stay, but no longer show who reviewed them. To block sign-in temporarily, use Deactivate instead.")}
                          confirmLabel={t("Remove")}
                          confirmVariant="danger"
                          variant="ghost-danger"
                          size="icon"
                          label={t("Remove")}
                        >
                          <Trash2 className="h-4 w-4" />
                        </ConfirmAction>
                      )}
                    </div>,
                  ]
                : []),
            ],
          }))}
        />
      </Card>
    </>
  );
}
