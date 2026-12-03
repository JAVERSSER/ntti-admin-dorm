"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, runAction } from "@/lib/actions";
import { expenseSchema, recurringExpenseSchema } from "@/lib/validation";
import { isBuiltinCategory, normalizeCategory } from "@/lib/expense-categories";
import type { ActionResult, RecurringExpense } from "@/lib/types";
import { getT } from "@/i18n/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** A built-in name becomes its key; a typed category already used with other capitals ("internet" vs "Internet") keeps the spelling already saved. */
async function cleanCategory(supabase: Supabase, category: string): Promise<string> {
  const value = normalizeCategory(category);
  if (isBuiltinCategory(value)) return value;
  const pattern = value.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data: same } = await supabase.from("dorm_expenses").select("category").ilike("category", pattern).limit(1);
  return same?.[0]?.category ?? value;
}

function revalidateExpenses() {
  revalidatePath("/expenses");
  revalidatePath("/payments");
  revalidatePath("/overview");
}

/** Dormitory date today (YYYY-MM-DD). */
function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Phnom_Penh" }).format(new Date());
}

/**
 * Add or edit an expense.
 * - `recurring_id` (new expense only): the monthly bill it is recorded from.
 * - `repeat` checked (an expense not yet from a bill): also saves it as a monthly bill, starting with its month.
 */
export async function saveExpense(id: string | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const input = expenseSchema.parse({
      category: formData.get("category"),
      title: formData.get("title"),
      amount: formData.get("amount"),
      for_month: formData.get("for_month"),
      spent_on: formData.get("spent_on"),
      payee_name: formData.get("payee_name"),
      note: formData.get("note"),
    });
    const fromBill = !id && formData.get("recurring_id") ? z.uuid().parse(formData.get("recurring_id")) : null;
    const repeat = !fromBill && formData.get("repeat") === "on";
    const supabase = await createClient();
    input.category = await cleanCategory(supabase, input.category);

    // "Repeat every month": the bill is saved first, so the expense can point to it.
    let newBill: string | null = null;
    if (repeat) {
      const { category, title, amount, payee_name, note } = input;
      const { data, error } = await supabase
        .from("recurring_expenses")
        .insert({ category, title, amount, payee_name, note, start_month: input.for_month, created_by: admin.id })
        .select("id")
        .single();
      if (error) return { ok: false, error: dbErrorMessage(error) };
      newBill = data.id as string;
    }
    const recurring_id = fromBill ?? newBill;

    const { error } = id
      ? await supabase.from("dorm_expenses").update(newBill ? { ...input, recurring_id: newBill } : input).eq("id", z.uuid().parse(id))
      : await supabase.from("dorm_expenses").insert({ ...input, recurring_id, created_by: admin.id });
    if (error) {
      // Leave no bill behind when its first expense could not be saved.
      if (newBill) await supabase.from("recurring_expenses").delete().eq("id", newBill);
      return { ok: false, error: dbErrorMessage(error) };
    }
    revalidateExpenses();
    if (newBill) return { ok: true, message: "Expense saved. It now shows in Monthly bills every month." };
    return { ok: true, message: id ? "Expense updated." : "Expense added." };
  });
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("dorm_expenses").delete().eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidateExpenses();
    return { ok: true, message: "Expense deleted." };
  });
}

/** Change a monthly bill (amount, who is paid, …). Expenses already recorded keep their own amounts. */
export async function saveBill(id: string, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const input = recurringExpenseSchema.parse({
      category: formData.get("category"),
      title: formData.get("title"),
      amount: formData.get("amount"),
      payee_name: formData.get("payee_name"),
      note: formData.get("note"),
    });
    const supabase = await createClient();
    input.category = await cleanCategory(supabase, input.category);
    const { error } = await supabase.from("recurring_expenses").update(input).eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/expenses");
    return { ok: true, message: "Monthly bill updated." };
  });
}

/** Stop a monthly bill: it no longer shows. Expenses already recorded from it are kept. */
export async function stopBill(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("recurring_expenses").delete().eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/expenses");
    return { ok: true, message: "Monthly bill stopped. Expenses already recorded are kept." };
  });
}

/** Record every monthly bill not yet recorded for `month` (YYYY-MM), with its saved amount, spent today. */
export async function recordAllBills(month: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const forMonth = `${z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(month)}-01`;
    const supabase = await createClient();
    const [billsRes, doneRes] = await Promise.all([
      supabase.from("recurring_expenses").select("*").lte("start_month", forMonth),
      supabase.from("dorm_expenses").select("recurring_id").eq("for_month", forMonth).not("recurring_id", "is", null),
    ]);
    const error = billsRes.error ?? doneRes.error;
    if (error) return { ok: false, error: dbErrorMessage(error) };
    const done = new Set((doneRes.data ?? []).map((e) => e.recurring_id as string));
    const todo = ((billsRes.data ?? []) as RecurringExpense[]).filter((b) => !done.has(b.id));
    if (todo.length === 0) return { ok: true, message: "Every monthly bill is already recorded." };

    const spent_on = today();
    const { error: insertError } = await supabase.from("dorm_expenses").insert(
      todo.map((b) => ({
        category: b.category,
        title: b.title,
        amount: b.amount,
        payee_name: b.payee_name,
        note: b.note,
        for_month: forMonth,
        spent_on,
        recurring_id: b.id,
        created_by: admin.id,
      })),
    );
    if (insertError) return { ok: false, error: dbErrorMessage(insertError) };
    revalidateExpenses();
    return { ok: true, message: (await getT())("{n} monthly bills recorded.", { n: todo.length }) };
  });
}
