"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, runAction } from "@/lib/actions";
import { expenseSchema } from "@/lib/validation";
import { isBuiltinCategory, normalizeCategory } from "@/lib/expense-categories";
import type { ActionResult } from "@/lib/types";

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
    const supabase = await createClient();
    input.category = normalizeCategory(input.category);
    // A typed category already used with other capitals ("internet" vs "Internet") keeps the spelling already saved.
    if (!isBuiltinCategory(input.category)) {
      const pattern = input.category.replace(/[\\%_]/g, (c) => `\\${c}`);
      const { data: same } = await supabase.from("dorm_expenses").select("category").ilike("category", pattern).limit(1);
      if (same?.[0]?.category) input.category = same[0].category;
    }
    const { error } = id
      ? await supabase.from("dorm_expenses").update(input).eq("id", z.uuid().parse(id))
      : await supabase.from("dorm_expenses").insert({ ...input, created_by: admin.id });
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/expenses");
    revalidatePath("/payments");
    revalidatePath("/overview");
    return { ok: true, message: id ? "Expense updated." : "Expense added." };
  });
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("dorm_expenses").delete().eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/expenses");
    revalidatePath("/payments");
    revalidatePath("/overview");
    return { ok: true, message: "Expense deleted." };
  });
}
