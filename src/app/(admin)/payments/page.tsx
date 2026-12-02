import { after } from "next/server";
import { cleanupOldPayments } from "@/lib/cleanup";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatMonth, monthRange, sanitizeSearch } from "@/lib/format";
import { fetchAll } from "@/lib/fetch-all";
import { getFirstPaymentMonth, getPayMonth, isPickableMonth, payPageMonths, pickableMonths } from "@/lib/pay-month";
import { PageHeader } from "@/components/ui/page-header";
import { FilterBar } from "@/components/ui/filter-bar";
import { RefreshButton } from "@/components/ui/refresh-button";
import { ErrorNotice } from "@/components/ui/empty-state";
import { MonthSelect } from "./month-select";
import { PaymentsBoard, type BoardRow } from "./payments-board";
import { monthlyFee, paidAmount } from "@/lib/money";
import type { PaymentSubmission } from "@/lib/types";
import { getT } from "@/i18n/server";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { unconfirmedQrs } from "@/lib/unconfirmed-qrs";
import { getCashFormOptions } from "@/lib/cash-options";
import { RecordCashButton } from "./cash/cash-form";
import { receiptLink } from "@/lib/receipt";

/** Safety cap: 60 kept months × ~500 residents fits under this. */
const MAX_ROWS = 40_000;

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  const sp = await searchParams;
  // Payments older than PAYMENT_RETENTION_MONTHS (60) are deleted automatically.
  after(() => cleanupOldPayments().catch(() => {}));
  // "This month" from the payment schedule (during a month's extra days, still that month), and the month after it.
  const [payMonth, firstMonth] = await Promise.all([getPayMonth(), getFirstPaymentMonth()]);
  const months = payPageMonths(payMonth, firstMonth);
  const monthParam = one(sp.month) || payMonth;
  const month = monthParam === "all" || isPickableMonth(monthParam, payMonth) ? monthParam : payMonth;
  const range = month === "all" ? null : monthRange(month);
  const room = one(sp.room);
  const q = sanitizeSearch(one(sp.q));

  const supabase = await createClient();
  const t = await getT();

  // Every status is loaded at once; the status tabs and paging then work in the browser.
  const oldest = `${months.at(-1)!.value}-01`;
  const buildList = () => {
    let list = supabase.from("payment_submissions").select("*");
    if (room) list = list.eq("room", room);
  // "All months" = every month offered (back to the oldest payment).
    list = range ? list.eq("for_month", `${month}-01`) : list.gte("for_month", oldest);
    if (q) list = list.or(`student_name.ilike.%${q}%,reference.ilike.%${q}%,receipt_no.ilike.%${q}%`);
    return list;
  };

  const [listRes, roomsRes, fee, unconfirmed, cashOptions] = await Promise.all([
    // In pages of 1000: Supabase returns at most 1000 rows per request.
    fetchAll<PaymentSubmission>((from, to) => buildList().order("created_at", { ascending: false }).order("id").range(from, to), MAX_ROWS),
    supabase.from("rooms").select("name").order("name"),
    monthlyFee(supabase),
    unconfirmedQrs(),
    getCashFormOptions(supabase),
  ]);
  const toCheck = unconfirmed.needsCheck.length;
  const data = (listRes.data ?? []) as PaymentSubmission[];

  // Short-lived links so private screenshots can be shown in the browser.
  const urls = new Map<string, string>();
  const slipPaths = data.map((r) => r.slip_path).filter((p): p is string => Boolean(p));
  if (slipPaths.length) {
    const { data: signed } = await supabase.storage.from("payment-slips").createSignedUrls(slipPaths, 60 * 60);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }

  const rows: BoardRow[] = data.map((r) => ({
    ...r,
    imageUrl: r.slip_path ? (urls.get(r.slip_path) ?? null) : null,
    forMonthLabel: t.date(formatMonth(r.for_month)),
    submittedAt: t.date(formatDateTime(r.created_at)),
    reviewedAtLabel: r.reviewed_at ? t.date(formatDateTime(r.reviewed_at)) : null,
    paid: paidAmount(r, fee),
    // Approved payments have a receipt the office can download or send to the student.
    receiptUrl: r.status === "approved" ? receiptLink(r.reference) : null,
  }));

  const periodLabel = t.date(range ? range.label : `${months.at(-1)!.label} – ${months[0].label}`);

  return (
    <>
      <PageHeader title={t("Payments")} back={{ href: "/overview", label: t("Overview") }} description={t("Payment screenshots submitted by residents · paying for {period}", { period: periodLabel })} actions={
          <>
            <RecordCashButton options={cashOptions} />
            <Link
              href="/payments/unconfirmed"
              className={buttonClasses(toCheck ? "danger" : "secondary", "md")}
              title={t("Payment QRs that expired before anyone saw them paid")}
            >
              {toCheck > 0 && <AlertTriangle className="h-4 w-4" />}
              {t("Unconfirmed QRs")}
              {toCheck > 0 && <span className="rounded-full bg-white/25 px-1.5 text-xs tabular-nums">{toCheck}</span>}
            </Link>
            <RefreshButton />
          </>
        } />
      {listRes.error && <ErrorNotice message={listRes.error.message} />}

      <PaymentsBoard
        rows={rows}
        fee={fee}
        periodLabel={periodLabel}
        filtered={Boolean(q || room)}
        // Keyed: the board renders it next to other children, and an element built on the server needs a key there.
        toolbar={
          <FilterBar
            key="toolbar"
            searchPlaceholder={t("Search name, reference or receipt no.…")}
            filters={[{ name: "room", label: t("Room"), options: (roomsRes.data ?? []).map((r) => ({ value: r.name, label: r.name })) }]}
          >
            <MonthSelect value={month} options={months} {...pickableMonths(payMonth)} />
          </FilterBar>
        }
      />
    </>
  );
}
