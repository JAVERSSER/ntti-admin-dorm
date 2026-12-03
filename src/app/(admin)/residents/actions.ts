"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, formToObject, runAction } from "@/lib/actions";
import { residentSchema } from "@/lib/validation";
import { parseCsv } from "@/lib/csv";
import { readFirstSheet } from "@/lib/xlsx";
import { RESIDENT_COLUMNS, checkResidentTable, otherFileError, unguardCell } from "@/lib/resident-csv";
import type { ActionResult } from "@/lib/types";
import { getT } from "@/i18n/server";
import { syncResidentLists } from "@/lib/resident-lists";

export async function saveResident(id: string | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    // A value typed with "Type another…" is added to its list (Rooms, Degrees, Majors, Grades, Schools).
    const {
      residents: [input],
    } = await syncResidentLists(supabase, [residentSchema.parse(formToObject(formData))]);
    const { error } = id
      ? await supabase.from("dorm_residents").update(input).eq("id", z.uuid().parse(id))
      : await supabase.from("dorm_residents").insert(input);
    if (error) return { ok: false, error: dbErrorMessage(error) };
    // A room head's phone is also their room's phone: keep the two the same.
    // (Fails quietly until the room head migration is run: then no room has a head.)
    if (id && input.phone !== undefined) {
      await supabase.from("rooms").update({ phone: input.phone }).eq("head_resident_id", id);
    }
    revalidatePath("/residents");
    revalidatePath("/setup");
    revalidatePath("/overview");
    return { ok: true, message: id ? "Resident updated." : "Resident added." };
  });
}

export async function setResidentActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("dorm_residents").update({ is_active: active }).eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/residents");
    revalidatePath("/setup");
    revalidatePath("/overview");
    return { ok: true, message: active ? "Resident moved back in." : "Resident marked as moved out." };
  });
}

/** Remove a resident for good. Their past payment screenshots are kept (they match by name, not by id). */
export async function deleteResident(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("dorm_residents").delete().eq("id", z.uuid().parse(id));
    if (error) return { ok: false, error: dbErrorMessage(error) };
    revalidatePath("/residents");
    revalidatePath("/setup");
    revalidatePath("/overview");
    return { ok: true, message: "Resident deleted." };
  });
}

/**
 * Import residents from an Excel (.xlsx, first sheet) or CSV file that follows the sample file (/residents/sample) exactly: same columns,
 * same order, no extra columns or cells. Anything else is rejected and nothing is imported.
 * A row whose room + name already exists updates that resident; any other row is added. Nothing is deleted.
 */
export async function importResidents(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const t = await getT();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose an Excel (.xlsx) or CSV file." };
    if (file.size > 2 * 1024 * 1024) return { ok: false, error: "File is too large (max 2 MB)." };
    const isXlsx = /\.xlsx$/i.test(file.name);
    if (!isXlsx && !/\.csv$/i.test(file.name)) {
      return {
        ok: false,
        error: /\.xls$/i.test(file.name)
          ? "Rejected: old Excel files (.xls) are not supported. In Excel choose File → Save As → “Excel Workbook (.xlsx)”, then upload that."
          : "Rejected: upload the sample Excel (.xlsx) or a .csv file that follows it.",
      };
    }

    let table: string[][];
    try {
      table = isXlsx ? await readFirstSheet(await file.arrayBuffer(), "Students") : parseCsv(await file.text());
    } catch {
      return { ok: false, error: "Rejected: this file can't be opened. Save it again in Excel as .xlsx or CSV UTF-8." };
    }
    const layoutError = checkResidentTable(table, t);
    if (layoutError) {
      // The sample's "Students" sheet was deleted or renamed: say so instead of listing columns.
      // (A different file altogether, such as another export, gets the "wrong file" message instead.)
      const missingSheet = isXlsx && (table as { found?: boolean }).found === false && !otherFileError(table, t);
      return { ok: false, error: missingSheet ? t("Rejected: the “Students” sheet is missing. Put your residents in the “Students” sheet of the sample file (don't delete or rename it), then upload again.") : layoutError };
    }
    const columns = RESIDENT_COLUMNS;

    const parsed: z.infer<typeof residentSchema>[] = [];
    const problems: string[] = [];
    const seen = new Set<string>();
    table.slice(1).forEach((cells, i) => {
      const obj: Record<string, string> = {};
      columns.forEach((c, j) => {
        obj[c] = unguardCell(cells[j] ?? "");
      });
      const res = residentSchema.safeParse(obj);
      if (!res.success) {
        problems.push(t("row {n}: {problem}", { n: i + 2, problem: t(res.error.issues[0].message) }));
        return;
      }
      const key = `${res.data.room.toLowerCase()}|${res.data.full_name.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      parsed.push(res.data);
    });
    if (problems.length) {
      return { ok: false, error: t("Rejected: nothing imported. Fix {n} row(s): {rows}", { n: problems.length, rows: `${problems.slice(0, 5).join("; ")}${problems.length > 5 ? "…" : ""}` }) };
    }

    const supabase = await createClient();
    // Add every room, degree, major, grade and school the file uses to its list; schools are stored by code.
    const synced = await syncResidentLists(supabase, parsed);
    parsed.splice(0, parsed.length, ...synced.residents);
    const newRooms = synced.newRooms;

    const { data: existing, error: readError } = await supabase.from("dorm_residents").select("id, room, full_name").limit(5000);
    if (readError) return { ok: false, error: dbErrorMessage(readError) };
    const ids = new Map(existing.map((r) => [`${r.room.toLowerCase()}|${r.full_name.toLowerCase()}`, r.id as string]));

    const inserts = parsed.filter((r) => !ids.has(`${r.room.toLowerCase()}|${r.full_name.toLowerCase()}`));
    const updates = parsed
      .map((r) => ({ id: ids.get(`${r.room.toLowerCase()}|${r.full_name.toLowerCase()}`), ...r }))
      .filter((r): r is typeof r & { id: string } => !!r.id);

    if (inserts.length) {
      const { error } = await supabase.from("dorm_residents").insert(inserts);
      if (error) return { ok: false, error: dbErrorMessage(error) };
    }
    if (updates.length) {
      const { error } = await supabase.from("dorm_residents").upsert(updates, { onConflict: "id" });
      if (error) return { ok: false, error: dbErrorMessage(error) };
    }

    revalidatePath("/residents");
    revalidatePath("/setup");
    revalidatePath("/overview");
    return {
      ok: true,
      message: newRooms
        ? t("Upload passed: {added} added, {updated} updated, {rooms} new room(s).", { added: inserts.length, updated: updates.length, rooms: newRooms })
        : t("Upload passed: {added} added, {updated} updated.", { added: inserts.length, updated: updates.length }),
    };
  });
}
