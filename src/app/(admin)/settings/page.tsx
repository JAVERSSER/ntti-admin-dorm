import { Fragment } from "react";
import { AlertTriangle, Power, PowerOff, Trash2, UserCheck, UserX } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { closedDaysToday, formatDateTime, monthOptions } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SortableTable } from "@/components/ui/sortable-table";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { ErrorNotice } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { ClosedMessageForm, DefaultScheduleForm, EditAdminButton, ExportReportForm, MonthlyFeeForm, NewAdminButton } from "./forms";
import { currentPayMonth, monthName, openMonths, parseDefault, parsePeriods, scheduleWarnings, shiftMonth, upcomingWindows } from "@/lib/payment-periods";
import { deleteAdmin, setAdminActive, setPaymentQrEnabled } from "./actions";
import type { Admin, AppSettings } from "@/lib/types";
import { getT } from "@/i18n/server";


export default async function SettingsPage() {
  const supabase = await createClient();
  const t = await getT();
  const [me, { data: settings, error }, { data: admins }] = await Promise.all([
    requireAdmin(),
    supabase.from("app_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("admins").select("*").order("created_at"),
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
  const payableNow = openMonths(today, periods, def);
  // Settings → Payment QR: when off, residents cannot make new payment QRs (missing column = on).
  const qrEnabled = (settings as AppSettings | null)?.payment_qr_enabled !== false;
  const openToday = qrEnabled && payableNow.length > 0;
  // Any days no month can be paid over the next 6 payment months (from the month before,
  // so a gap leading into this month shows too): flagged on the "Payments today" tile.
  const warnings = scheduleWarnings(upcomingWindows(shiftMonth(payMonth, -1), 7, periods, def));

  // Turns new payment QRs off (or back on), after a confirmation.
  const qrSwitch = (
    <ConfirmAction
      action={setPaymentQrEnabled.bind(null, !qrEnabled)}
      title={t(qrEnabled ? "Turn off payment QR?" : "Turn on payment QR?")}
      description={t(
        qrEnabled
          ? "Residents will not be able to make new payment QRs until you turn it on again. QRs already shown are still recorded when paid."
          : "Residents will be able to make payment QRs again during the payment schedule.",
      )}
      confirmLabel={t(qrEnabled ? "Turn off" : "Turn on")}
      confirmVariant={qrEnabled ? "danger" : "primary"}
      variant={qrEnabled ? "secondary" : "primary"}
      size="sm"
    >
      {qrEnabled ? <PowerOff className="h-3.5 w-3.5" /> : <Power className="h-3.5 w-3.5" />} {t(qrEnabled ? "Turn off" : "Turn on")}
    </ConfirmAction>
  );

  return (
    <>
      <PageHeader title={t("Settings")} description={t("Monthly fee and administrator access.")} />
      {error && <ErrorNotice message={error.message} />}

      {/* At a glance: what residents see today. */}
      {/* Today: what residents see right now, with the Payment QR switch. */}
      {!qrEnabled && (
        <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 dark:border-red-900 dark:bg-red-950/40">
          <p className="flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-300">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {t("Payment QR is off: residents cannot pay right now.")}
          </p>
          {qrSwitch}
        </div>
      )}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col rounded-xl border border-slate-200 bg-surface p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">{t("Monthly fee")}</p>
          <p className={`mt-1 text-xl font-bold ${monthlyFee ? "text-slate-900" : "text-amber-700 dark:text-amber-400"}`}>{monthlyFee ? `$${monthlyFee.toFixed(2)}` : t("Not set")}</p>
          <a href="#payment" className="mt-auto pt-2 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400">{t("Change")} ›</a>
        </div>
        <div className="flex flex-col rounded-xl border border-slate-200 bg-surface p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">{t("Payments today")}</p>
          <p className={`mt-1 text-xl font-bold ${openToday ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{openToday ? t("Open") : t("Closed")}</p>
          {openToday && <p className="mt-0.5 text-xs text-slate-500">{t("For: {months}", { months: payableNow.map((m) => t.date(monthName(m))).join(", ") })}</p>}
          {!qrEnabled && <p className="mt-0.5 text-xs text-slate-500">{t("Payment QR is turned off")}</p>}
          {warnings.length > 0 && <a href="#schedule" className="mt-auto pt-2 text-xs font-medium text-amber-700 hover:underline dark:text-amber-400">{t("Schedule needs checking")} ›</a>}
        </div>
        <div id="payment-qr" className="flex flex-col rounded-xl border border-slate-200 bg-surface p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500" title={t("Turn this off to stop residents from making new payment QRs, e.g. when payments cannot be seen in the admin. They see that payments are closed, with the message below. QRs already shown are still recorded when paid.")}>
            {t("Payment QR")}
          </p>
          <p className={`mt-1 text-xl font-bold ${qrEnabled ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{t(qrEnabled ? "On" : "Off")}</p>
          <p className="mt-0.5 text-xs text-slate-500">{t(qrEnabled ? "Residents can make payment QRs." : "No new payment QRs.")}</p>
          {qrEnabled && <div className="mt-auto pt-2">{qrSwitch}</div>}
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
            <DefaultScheduleForm key={JSON.stringify(rawDefault ?? null)} value={def} builtIn={rawDefault == null} periods={periods} today={today} />
            <ClosedMessageForm
              key={(settings as AppSettings | null)?.payment_closed_message ?? ""}
              saved={(settings as AppSettings | null)?.payment_closed_message?.trim() || null}
            />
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
