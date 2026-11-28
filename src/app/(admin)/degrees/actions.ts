"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, formToObject, runAction } from "@/lib/actions";
import { moveRow, nextSortOrder } from "@/lib/list-order";
import { degreeSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/types";

export async function saveDegree(id: string | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const input = degreeSchema.parse(formToObject(formData));
    const supabase = await createClient();
    const { error } = id
      ? await supabase.from("degrees").update(input).eq("id", z.uuid().parse(id))
      : await supabase.from("degrees").insert({ ...input, sort_order: await nextSortOrder(supabase, "degrees") });
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/degrees");
    revalidatePath("/residents");
    return { ok: true, message: id ? "Degree updated." : "Degree added." };
  });
}

export async function setDegreeActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("degrees").update({ is_active: active }).eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/degrees");
    revalidatePath("/residents");
    return { ok: true, message: active ? "Degree shown on the resident form." : "Degree hidden from the resident form." };
  });
}

/** Move a degree one place up or down in the list order. */
export async function moveDegree(id: string, direction: "up" | "down"): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    await moveRow(supabase, "degrees", z.uuid().parse(id), z.enum(["up", "down"]).parse(direction));
    revalidatePath("/degrees");
    revalidatePath("/residents");
    return { ok: true };
  });
}

/** Permanently remove a degree. Past records keep the name as text. */
export async function deleteDegree(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { data, error } = await supabase.from("degrees").delete().eq("id", z.uuid().parse(id)).select("id");
    if (error) return { ok: false, error: dbErrorMessage(error) };
    if (!data?.length) return { ok: false, error: "Degree not found or you are not allowed to delete it." };
    revalidatePath("/degrees");
    return { ok: true, message: "Degree deleted." };
  });
}
