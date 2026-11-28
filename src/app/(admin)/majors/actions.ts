"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, formToObject, runAction } from "@/lib/actions";
import { moveRow, nextSortOrder } from "@/lib/list-order";
import { majorSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/types";

export async function saveMajor(id: string | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const input = majorSchema.parse(formToObject(formData));
    const supabase = await createClient();
    const { error } = id
      ? await supabase.from("majors").update(input).eq("id", z.uuid().parse(id))
      : await supabase.from("majors").insert({ ...input, sort_order: await nextSortOrder(supabase, "majors") });
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/majors");
    revalidatePath("/residents");
    return { ok: true, message: id ? "Major updated." : "Major added." };
  });
}

export async function setMajorActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("majors").update({ is_active: active }).eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/majors");
    revalidatePath("/residents");
    return { ok: true, message: active ? "Major shown on the resident form." : "Major hidden from the resident form." };
  });
}

/** Move a major one place up or down in the list order. */
export async function moveMajor(id: string, direction: "up" | "down"): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    await moveRow(supabase, "majors", z.uuid().parse(id), z.enum(["up", "down"]).parse(direction));
    revalidatePath("/majors");
    revalidatePath("/residents");
    return { ok: true };
  });
}

/** Permanently remove a major. Past records keep the name as text. */
export async function deleteMajor(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { data, error } = await supabase.from("majors").delete().eq("id", z.uuid().parse(id)).select("id");
    if (error) return { ok: false, error: dbErrorMessage(error) };
    if (!data?.length) return { ok: false, error: "Major not found or you are not allowed to delete it." };
    revalidatePath("/majors");
    return { ok: true, message: "Major deleted." };
  });
}
