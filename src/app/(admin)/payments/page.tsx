import { after } from "next/server";
import { cleanupOldPayments } from "@/lib/cleanup";
import { createClient } from "@/lib/supabase/server";
import { currentMonth, formatDateTime, formatMonth, keptMonths, monthRange, sanitizeSearch } from "@/lib/format";
import { matchPayments, nameKey } from "@/lib/match";
import { monthlyFee, paidAmount } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { FilterBar } from "@/components/ui/filter-bar";
import { RefreshButton } from "@/components/ui/refresh-button";
import { ErrorNotice } from "@/components/ui/empty-state";
import { MonthSelect } from "./month-select";
import { PaymentsBoard, type BoardRow } from "./payments-board";
import type { DormResident, PaymentSubmission } from "@/lib/types";
import { getT } from "@/i18n/server";

/** Safety cap: 3 kept months × ~500 residents fits well under this. */
const MAX_ROWS = 3000;

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  const sp = await searchParams;
  // Only the last 3 months (this month included) are kept; older payments are deleted automatically.
  after(() => cleanupOldPayments().catch(() => {}));
  const months = keptMonths();
  const monthParam = one(sp.month) || currentMonth();
  const month = monthParam === "all" || months.some((m) => m.value === monthParam) ? monthParam : currentMonth();
  const range = month === "all" ? null : monthRange(month);
  const room = one(sp.room);
  const q = sanitizeSearch(one(sp.q));

  const supabase = await createClient();
  const t = await getT();

  // Every status is loaded at once; the status tabs and paging then work in the browser.
  let list = supabase.from("payment_submissions").select("*");
  if (room) list = list.eq("room", room);
  // "All months" = the kept months only, even before the cleanup has run.
  list = range ? list.eq("for_month", `${month}-01`) : list.gte("for_month", `${months.at(-1)!.value}-01`);
  if (q) list = list.or(`student_name.ilike.%${q}%,reference.ilike.%${q}%`);

  let residentsQ = supabase.from("dorm_residents").select("id, room, full_name").eq("is_active", true).limit(2000);
  if (room) residentsQ = residentsQ.eq("room", room);

  let expensesQ = supabase.from("dorm_expenses").select("amount");
  expensesQ = range ? expensesQ.eq("for_month", `${month}-01`) : expensesQ.gte("for_month", `${months.at(-1)!.value}-01`);

  const [listRes, roomsRes, residentsRes, fee, expensesRes] = await Promise.all([
    list.order("created_at", { ascending: false }).limit(MAX_ROWS),
    supabase.from("rooms").select("name").order("name"),
    residentsQ,
    monthlyFee(supabase),
    expensesQ.limit(5000),
  ]);
  const data = (listRes.data ?? []) as PaymentSubmission[];

  // Money for the period: what the residents owe, what came in, and what is still owed.
  // Remaining is counted per resident and month (matched by name like the Residents page),
  // so students who never sent anything are included.
  const qKey = nameKey(q);
  const residents = ((residentsRes.data ?? []) as Pick<DormResident, "id" | "room" | "full_name">[]).filter(
    (r) => !qKey || nameKey(r.full_name).includes(qKey),
  );
  const periodMonths = range ? [month] : months.map((m) => m.value);
  const collected = data.reduce((sum, r) => sum + paidAmount(r, fee), 0);
  let remaining = 0;
  let unpaidCount = 0;
  if (fee) {
    for (const m of periodMonths) {
      const { result } = matchPayments(residents, data.filter((r) => r.for_month.startsWith(m)));
      for (const r of residents) {
        const left = Math.max(0, fee - paidAmount(result.get(r.id)?.submission, fee));
        remaining += left;
        if (left > 0) unpaidCount += 1;
      }
    }
  }
  const money = {
    fee,
    due: fee ? fee * residents.length * periodMonths.length : 0,
    collected,
    remaining,
    unpaidCount,
    residents: residents.length,
    months: periodMonths.length,
    // null when the expenses table does not exist yet (migration not run).
    spent: expensesRes.error ? null : (expensesRes.data ?? []).reduce((sum, e) => sum + Number(e.amount), 0),
    monthParam: month,
  };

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
  }));

  const periodLabel = t.date(range ? range.label : `${months[1].label} – ${months[0].label}`);

  return (
    <>
      <PageHeader title={t("Payments")} description={t("Payment screenshots submitted by residents · paying for {period}", { period: periodLabel })} actions={<RefreshButton />} />
      {listRes.error && <ErrorNotice message={listRes.error.message} />}

      <PaymentsBoard
        rows={rows}
        periodLabel={periodLabel}
        money={money}
        filtered={Boolean(q || room)}
        // Keyed: the board renders it next to other children, and an element built on the server needs a key there.
        toolbar={
          <FilterBar
            key="toolbar"
            searchPlaceholder={t("Search name or reference…")}
            filters={[{ name: "room", label: t("Room"), options: (roomsRes.data ?? []).map((r) => ({ value: r.name, label: r.name })) }]}
          >
            <MonthSelect value={month} options={months} />
          </FilterBar>
        }
      />
    </>
  );
}
