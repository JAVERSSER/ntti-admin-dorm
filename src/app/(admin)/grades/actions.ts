"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, formToObject, runAction } from "@/lib/actions";
import { moveRow, nextSortOrder } from "@/lib/list-order";
import { gradeSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/types";

export async function saveGrade(id: string | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const input = gradeSchema.parse(formToObject(formData));
    const supabase = await createClient();
    const { error } = id
      ? await supabase.from("grades").update(input).eq("id", z.uuid().parse(id))
      : await supabase.from("grades").insert({ ...input, sort_order: await nextSortOrder(supabase, "grades") });
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/grades");
    return { ok: true, message: id ? "Grade updated." : "Grade added." };
  });
}

export async function setGradeActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("grades").update({ is_active: active }).eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/grades");
    return { ok: true, message: active ? "Grade shown on the payment form." : "Grade hidden from the payment form." };
  });
}

/** Move a grade one place up or down in the list order. */
export async function moveGrade(id: string, direction: "up" | "down"): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    await moveRow(supabase, "grades", z.uuid().parse(id), z.enum(["up", "down"]).parse(direction));
    revalidatePath("/grades");
    return { ok: true };
  });
}

/** Permanently remove a grade. Past records keep the name as text. */
export async function deleteGrade(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { data, error } = await supabase.from("grades").delete().eq("id", z.uuid().parse(id)).select("id");
    if (error) return { ok: false, error: dbErrorMessage(error) };
    if (!data?.length) return { ok: false, error: "Grade not found or you are not allowed to delete it." };
    revalidatePath("/grades");
    return { ok: true, message: "Grade deleted." };
  });
}
