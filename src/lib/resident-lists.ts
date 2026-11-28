import "server-only";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { nextSortOrder } from "./list-order";

/** The fields of a resident that come from a list page (Rooms, Degrees, Majors, Grades, Schools). */
interface ListValues {
  room: string;
  degree?: string | null;
  major?: string | null;
  grade?: string | null;
  institution?: string | null;
}

const CODE_RE = /^[A-Z0-9_-]{2,20}$/;
const key = (v: string) => v.trim().toLowerCase();

/** Add every name not on `table` yet (case-insensitive). Ordered tables get new rows at the end. Returns how many were added. */
async function addMissing(
  supabase: SupabaseClient,
  table: "rooms" | "degrees" | "majors" | "grades",
  names: (string | null | undefined)[],
): Promise<number> {
  const wanted = new Map<string, string>();
  for (const n of names) if (n?.trim() && !wanted.has(key(n))) wanted.set(key(n), n.trim());
  if (!wanted.size) return 0;

  const { data, error } = await supabase.from(table).select("name");
  if (error) return 0; // Table missing (migration not run): leave the list as it is.
  for (const r of data) wanted.delete(key(r.name as string));
  if (!wanted.size) return 0;

  const missing = [...wanted.values()];
  const first = table === "rooms" ? 0 : await nextSortOrder(supabase, table);
  const rows = missing.map((name, i) => (table === "rooms" ? { name } : { name, sort_order: first + i * 10 }));
  const { error: insertError } = await supabase.from(table).insert(rows);
  return insertError ? 0 : rows.length;
}

/** A short code for a school typed by hand: the name itself if it already looks like a code, else its initials. */
function codeFor(name: string, taken: Set<string>): string {
  const plain = name.trim().toUpperCase();
  let base = CODE_RE.test(plain)
    ? plain
    : plain
        .split(/[^A-Z0-9]+/)
        .filter(Boolean)
        .map((w) => (/^\d+$/.test(w) ? w : w[0]))
        .join("");
  if (base.length < 2) base = plain.replace(/[^A-Z0-9]/g, "").slice(0, 20);
  if (base.length < 2) base = "SCHOOL";
  base = base.slice(0, 17);
  let code = base;
  for (let i = 2; taken.has(code); i++) code = `${base}-${i}`;
  return code;
}

/**
 * Map each school value to the code on the Schools page, adding a school for any value typed by hand.
 * A value matching an existing code or name (case-insensitive) uses that school's code.
 * Returns the code to store for each value, and how many schools were added.
 */
async function resolveSchools(supabase: SupabaseClient, values: (string | null | undefined)[]): Promise<{ codes: Map<string, string>; added: number }> {
  const codes = new Map<string, string>();
  const typed = [...new Set(values.filter((v): v is string => !!v?.trim()).map((v) => v.trim()))];
  if (!typed.length) return { codes, added: 0 };

  const { data, error } = await supabase.from("institutions").select("code, name");
  if (error) return { codes, added: 0 };
  const byKey = new Map<string, string>();
  for (const s of data) {
    byKey.set(key(s.code as string), s.code as string);
    byKey.set(key(s.name as string), s.code as string);
  }
  const taken = new Set(data.map((s) => s.code as string));

  const inserts: { code: string; name: string }[] = [];
  for (const v of typed) {
    const known = byKey.get(key(v));
    if (known) {
      codes.set(v, known);
      continue;
    }
    // The name column needs at least 2 characters; a 1-character value stays as typed.
    if (v.length < 2) continue;
    const code = codeFor(v, taken);
    taken.add(code);
    byKey.set(key(v), code);
    inserts.push({ code, name: v.slice(0, 160) });
    codes.set(v, code);
  }
  if (!inserts.length) return { codes, added: 0 };
  const { error: insertError } = await supabase.from("institutions").insert(inserts);
  if (insertError) {
    // Keep what the admin typed rather than a code that was not saved.
    for (const s of inserts) codes.delete(s.name);
    return { codes, added: 0 };
  }
  return { codes, added: inserts.length };
}

/**
 * Make sure every room, degree, major, grade and school a resident uses is on its list page,
 * so a value picked with "Type another…" shows up there (and in the report export) like the others.
 * Returns the residents with each school replaced by its code, and how many rooms were added.
 */
export async function syncResidentLists<T extends ListValues>(supabase: SupabaseClient, residents: T[]): Promise<{ residents: T[]; newRooms: number }> {
  const [newRooms, , , , schools] = await Promise.all([
    addMissing(supabase, "rooms", residents.map((r) => r.room)),
    addMissing(supabase, "degrees", residents.map((r) => r.degree)),
    addMissing(supabase, "majors", residents.map((r) => r.major)),
    addMissing(supabase, "grades", residents.map((r) => r.grade)),
    resolveSchools(supabase, residents.map((r) => r.institution)),
  ]);

  for (const path of ["/residents", "/rooms", "/degrees", "/majors", "/grades", "/institutions"]) revalidatePath(path);

  return {
    newRooms,
    residents: residents.map((r) => {
      const v = r.institution?.trim();
      const code = v ? schools.codes.get(v) : undefined;
      return code ? { ...r, institution: code } : r;
    }),
  };
}
