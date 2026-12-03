import { z } from "zod";

const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const trimmed = (v: unknown) => (typeof v === "string" ? v.trim() : v);

export const institutionSchema = z.object({
  code: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
    z.string().regex(/^[A-Z0-9_-]{2,20}$/, "2–20 characters: letters, numbers, - or _"),
  ),
  name: z.preprocess(trimmed, z.string().min(2, "Name is too short").max(160)),
  is_active: z.coerce.boolean().default(true),
});

/** An optional phone number: digits, spaces, + - ( ). Empty means none. */
const phoneField = () =>
  z.preprocess(emptyToNull, z.string().trim().max(30).regex(/^\+?[0-9][0-9 ()-]*$/, "Phone: numbers only, e.g. 012 345 678").nullable());

export const roomSchema = z.object({
  name: z.preprocess(trimmed, z.string().min(1, "Room name is required").max(40)),
  phone: phoneField(),
  // Only sent when editing a room; empty means no room head.
  head_resident_id: z.preprocess(emptyToNull, z.uuid("Choose a resident from the list").nullable()).optional(),
});

const optionalText = (max: number) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable());

export const residentSchema = z.object({
  room: z.preprocess(trimmed, z.string().min(1, "Room is required").max(40)),
  full_name: z.preprocess(trimmed, z.string().min(2, "Name is too short").max(120)),
  // Optional so an older upload file without this column leaves phone numbers as they are.
  phone: phoneField().optional(),
  // Optional so an older CSV without this column leaves degrees as they are.
  degree: optionalText(80).optional(),
  grade: optionalText(40),
  major: optionalText(160),
  institution: optionalText(160),
  note: optionalText(500),
});

export const degreeSchema = z.object({
  name: z.preprocess(trimmed, z.string().min(1, "Degree name is required").max(80)),
});

export const majorSchema = z.object({
  name: z.preprocess(trimmed, z.string().min(1, "Major name is required").max(160)),
});

export const gradeSchema = z.object({
  name: z.preprocess(trimmed, z.string().min(1, "Grade name is required").max(40)),
});

export const reviewSchema = z.object({
  id: z.uuid(),
  status: z.enum(["pending", "approved", "rejected"]),
  admin_note: z.preprocess(emptyToNull, z.string().trim().max(500).nullable()),
});

const usernameField = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() : v),
  z
    .string()
    .min(1, "Enter a username")
    .regex(/^[A-Za-z0-9._-]{3,32}$/, "3–32 characters: letters, numbers, . _ -"),
);

/** Admin passwords: long enough that guessing is not practical. */
const passwordField = z
  .string()
  .min(12, "Use at least 12 characters")
  .max(72, "Use at most 72 characters")
  .refine((v) => v.trim().length === v.length, "Do not start or end with a space")
  .refine((v) => !/^(.)\1+$/.test(v) && !/^(admin|password|123456)/i.test(v), "This password is too easy to guess");

export const newAdminSchema = z.object({
  username: usernameField,
  email: z.email(),
  role: z.enum(["admin", "super_admin"]),
  /** Optional: left blank, the account has no password until a super admin sets one with Edit. */
  password: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    passwordField.optional(),
  ),
});

/** Admin → Record cash payment: money a student paid by hand at the office. */
export const cashPaymentSchema = z.object({
  room: z.preprocess(trimmed, z.string().min(1, "Room is required").max(40)),
  student_name: z.preprocess((v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : v), z.string().min(2, "Name is too short").max(120)),
  grade: z.preprocess(trimmed, z.string().min(1, "Grade is required").max(40)),
  institution: z.preprocess(trimmed, z.string().min(1, "School is required").max(160)),
  for_month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month"),
  amount: z.coerce.number().min(0.01, "Enter the amount received").max(100000),
  received_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  note: z.preprocess(emptyToNull, z.string().trim().max(300).nullable()),
  /** How the money came: cash at the office, bank transfer to the office's account, or other. */
  method: z.enum(["cash", "bank", "other"]).default("cash"),
  /** Bank transaction ID or other proof (bank / other). */
  transfer_ref: z.preprocess(emptyToNull, z.string().trim().max(80).nullable()),
});

export const MANUAL_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank transfer" },
  { value: "other", label: "Other" },
] as const;
export type ManualMethod = (typeof MANUAL_METHODS)[number]["value"];

/** Flatten a ZodError into fieldErrors for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export const editAdminSchema = z.object({
  username: usernameField,
  email: z.email(),
  role: z.enum(["admin", "super_admin"]).optional(),
  password: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    passwordField.optional(),
  ),
});

export const EXPENSE_CATEGORIES = [
  { value: "security", label: "Security guard" },
  { value: "cleaning", label: "Cleaning" },
  { value: "utilities", label: "Water & electricity" },
  { value: "repair", label: "Repair & maintenance" },
  { value: "equipment", label: "New equipment" },
  { value: "other", label: "Other" },
] as const;

export const expenseSchema = z.object({
  // A built-in key ("security", …) or a category typed by hand; expense-categories.ts maps typed built-in names to their key.
  category: z.preprocess(trimmed, z.string("Choose a category").min(1, "Choose a category").max(60, "Category: at most 60 letters")),
  title: z.preprocess(trimmed, z.string().min(2, "Describe the expense").max(160)),
  amount: z.coerce.number("Enter an amount").min(0.01, "Enter an amount").max(1000000),
  for_month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month").transform((m) => `${m}-01`),
  spent_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  payee_name: optionalText(120),
  note: optionalText(500),
});

/** A monthly bill: the expense fields that stay the same every month. */
export const recurringExpenseSchema = expenseSchema.pick({ category: true, title: true, amount: true, payee_name: true, note: true });
