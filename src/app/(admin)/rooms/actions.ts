"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, formToObject, runAction } from "@/lib/actions";
import { roomSchema } from "@/lib/validation";
import { getT } from "@/i18n/server";
import type { ActionResult } from "@/lib/types";

export async function saveRoom(id: string | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const input = roomSchema.parse(formToObject(formData));
    const supabase = await createClient();
    const { data: saved, error } = id
      ? await supabase.from("rooms").update(input).eq("id", z.uuid().parse(id)).select("*").maybeSingle()
      : await supabase.from("rooms").insert(input).select("*").maybeSingle();
    if (error) {
      if (error.message?.includes("head_resident_id")) {
        return { ok: false, error: "Room head needs a database update: run supabase/migrations/20261202700000_room_head.sql." };
      }
      return { ok: false, error: dbErrorMessage(error) };
    }
    if (!saved) return { ok: false, error: "Room not found or you are not allowed to change it." };
    // The room phone and the room head's phone are the same number: copy it to the head's resident record.
    const headId = (saved as { head_resident_id?: string | null }).head_resident_id;
    if (headId) {
      const { data: head, error: headError } = await supabase
        .from("dorm_residents")
        .update({ phone: input.phone ?? null })
        .eq("id", headId)
        .select("id");
      if (headError) {
        const t = await getT();
        return { ok: false, error: t("Room saved, but the room head's phone was not updated: {error}", { error: t(dbErrorMessage(headError)) }) };
      }
      if (!head?.length) return { ok: false, error: "Room saved, but the room head was not found in Residents." };
    }
    revalidatePath("/residents");
    revalidatePath("/overview");
    revalidatePath("/setup");
    return { ok: true, message: id ? "Room updated." : "Room added." };
  });
}

export async function setRoomActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("rooms").update({ is_active: active }).eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/setup");
    return { ok: true, message: active ? "Room activated." : "Room hidden from the payment form." };
  });
}

/** Permanently remove a room. Past records keep the name as text. */
export async function deleteRoom(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { data, error } = await supabase.from("rooms").delete().eq("id", z.uuid().parse(id)).select("id");
    if (error) return { ok: false, error: dbErrorMessage(error) };
    if (!data?.length) return { ok: false, error: "Room not found or you are not allowed to delete it." };
    revalidatePath("/setup");
    return { ok: true, message: "Room deleted." };
  });
}
