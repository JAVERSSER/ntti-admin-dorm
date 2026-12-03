export type AdminRole = "super_admin" | "admin";
export type SubmissionStatus = "pending" | "approved" | "rejected";

export interface Admin {
  id: string;
  email: string;
  username: string;
  full_name: string;
  role: AdminRole;
  is_active: boolean;
  created_at: string;
}

export interface AppSettings {
  id: number;
  dormitory_name: string;
  payment_qr_path: string | null;
  /** Amount (USD) every dynamic PayWay KHQR asks for. */
  monthly_fee_usd: number | string | null;
  /** Dates (YYYY-MM-DD, Phnom Penh) on which residents cannot make a payment QR. */
  payment_closed_dates?: string[] | null;
  /** Optional reason shown to residents on a closed day. */
  payment_closed_note?: string | null;
  /** Day of the month (1–28) by which residents should have paid; null = no due day. */
  payment_due_day?: number | null;
  /** Own dates for this/next month: [{ month: "2026-12", opens: "2026-11-25", closes: "2026-12-10", note }]. */
  payment_periods?: unknown;
  /** Shown to residents when a month's payment time has ended; null = built-in text. */
  payment_closed_message?: string | null;
  /** Payment schedule every month follows; null = built-in (1st of the month before → last day of the month). */
  payment_default?: unknown;
  /** false = residents cannot make new payment QRs (Settings → Payment QR); missing = on. */
  payment_qr_enabled?: boolean | null;
  updated_at: string;
}

export interface Institution {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Room {
  id: string;
  name: string;
  /** Missing until the room phone migration is run. */
  phone?: string | null;
  /** The resident who heads the room. Missing until the room head migration is run. */
  head_resident_id?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Degree {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface Major {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface Grade {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface PaymentSubmission {
  id: string;
  reference: string;
  room: string;
  student_name: string;
  grade: string;
  institution: string;
  /** Screenshot in "payment-slips"; null for payments confirmed by ABA PayWay. */
  slip_path: string | null;
  amount: number | string | null;
  currency: string | null;
  payway_tran_id: string | null;
  payway_apv: string | null;
  paid_at: string | null;
  /** First day of the month this payment is for (YYYY-MM-01). */
  for_month: string;
  status: SubmissionStatus;
  admin_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  /** Paid after the month's last day to pay. */
  is_late?: boolean | null;
  /** Paid in cash at the office, recorded by an admin. */
  is_cash?: boolean | null;
  /** The admin who took the cash. */
  received_by?: string | null;
  /** Added by hand by an admin: how the money came (null for KHQR and screenshots). */
  manual_method?: "cash" | "bank" | "other" | null;
  /** Receipt number given by the database: C-… cash, B-… bank transfer, M-… other. */
  receipt_no?: string | null;
}

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };

export interface DormResident {
  id: string;
  room: string;
  full_name: string;
  phone: string | null;
  degree: string | null;
  major: string | null;
  grade: string | null;
  institution: string | null;
  note: string | null;
  is_active: boolean;
  created_at: string;
  /** Set by the page (not a column): this resident is the room head of their room. */
  is_room_head?: boolean;
}

/** A built-in key ("security", "cleaning", "utilities", "repair", "equipment", "other") or a category typed by hand. */
export type ExpenseCategory = string;

export interface DormExpense {
  id: string;
  category: ExpenseCategory;
  title: string;
  amount: number | string;
  /** First day of the month this expense belongs to (YYYY-MM-01). */
  for_month: string;
  /** Day the money was spent (YYYY-MM-DD). */
  spent_on: string;
  /** Who was paid (optional), e.g. the security guard's name. */
  payee_name?: string | null;
  note: string | null;
  /** The monthly bill this expense was recorded from, if any. */
  recurring_id?: string | null;
  created_by: string | null;
  created_at: string;
}

/** A monthly bill: an expense paid every month (security guard, cleaning, …), recorded by the admin each month. */
export interface RecurringExpense {
  id: string;
  category: ExpenseCategory;
  title: string;
  amount: number | string;
  payee_name: string | null;
  note: string | null;
  /** First month the bill is due (YYYY-MM-01); earlier months do not list it. */
  start_month: string;
  created_at: string;
}
