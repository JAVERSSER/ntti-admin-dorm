#!/usr/bin/env node
/**
 * Add the room 205 students (បន្ទប់លេខ 205) who are not in the database yet.
 *   node --env-file=.env.local scripts/add-room-205.mjs          (dry run: shows what would be added)
 *   node --env-file=.env.local scripts/add-room-205.mjs --yes    (actually add)
 * A student already in room 205 (same name, spaces ignored) is skipped. Nothing is changed or deleted.
 * Room 205, the grades and the school NETE are added to their list pages if missing.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
  process.exit(1);
}
const WRITE = process.argv.includes("--yes");
const supabase = createClient(url, key, { auth: { persistSession: false } });

const ROOM = "205";
const STUDENTS = [
  { full_name: "ភឿន សុវណ្ណតារា", institution: "PPI", grade: "C1" },
  { full_name: "អាត ជឹងប៉ាវ", institution: "NETE", grade: "Year 4" },
  { full_name: "នី ចំណាន", institution: "PPI", grade: "Year 5" },
  { full_name: "សេរី វឌ្ឍណៈ", institution: "PPI", grade: "Year 3" },
  { full_name: "តាំង យូរហេង", institution: "PPI", grade: "Year 3" },
].map((s) => ({ room: ROOM, ...s, full_name: s.full_name.normalize("NFC") }));

/** Same as the app's nameKey: spaces, zero-width characters and dots ignored. */
const nameKey = (s) => s.normalize("NFC").replace(/[\s​-‍﻿.]/g, "").toLowerCase();
const lc = (s) => s.trim().toLowerCase();

const { data: existing, error } = await supabase.from("dorm_residents").select("room, full_name, is_active").eq("room", ROOM);
if (error) throw new Error(`Read residents: ${error.message}`);
const have = new Set(existing.map((r) => nameKey(r.full_name)));

const toAdd = STUDENTS.filter((s) => !have.has(nameKey(s.full_name)));
for (const s of STUDENTS) console.log(`${have.has(nameKey(s.full_name)) ? "  already in  " : "  will add    "}${ROOM}  ${s.full_name}  ·  ${s.institution}  ·  ${s.grade}`);
if (existing.length) console.log(`\nAlready in room ${ROOM}: ${existing.map((r) => r.full_name + (r.is_active ? "" : " (moved out)")).join(", ")}`);

if (!toAdd.length) {
  console.log("\nNothing to add.");
  process.exit(0);
}
if (!WRITE) {
  console.log(`\nDry run: ${toAdd.length} would be added. Re-run with --yes to add them.`);
  process.exit(0);
}

// Lists: room, grades, school.
const { data: rooms } = await supabase.from("rooms").select("name");
if (!rooms?.some((r) => lc(r.name) === lc(ROOM))) {
  const { error: e } = await supabase.from("rooms").insert({ name: ROOM });
  if (e) throw new Error(`Add room: ${e.message}`);
}
const { data: grades } = await supabase.from("grades").select("name, sort_order");
let order = Math.max(0, ...(grades ?? []).map((g) => g.sort_order ?? 0));
const newGrades = [...new Set(toAdd.map((s) => s.grade))].filter((g) => !grades?.some((x) => lc(x.name) === lc(g)));
if (newGrades.length) {
  const { error: e } = await supabase.from("grades").insert(newGrades.map((name) => ({ name, sort_order: (order += 10) })));
  if (e) throw new Error(`Add grades: ${e.message}`);
}
const { data: schools } = await supabase.from("institutions").select("code");
const newSchools = [...new Set(toAdd.map((s) => s.institution))].filter((c) => !schools?.some((x) => x.code === c));
if (newSchools.length) {
  const { error: e } = await supabase.from("institutions").insert(newSchools.map((code) => ({ code, name: code })));
  if (e) throw new Error(`Add schools: ${e.message}`);
}

const { error: insErr } = await supabase.from("dorm_residents").insert(toAdd);
if (insErr) throw new Error(`Add residents: ${insErr.message}`);
console.log(`\nDone. Added ${toAdd.length} student(s) to room ${ROOM}.${newSchools.length ? ` New school(s): ${newSchools.join(", ")}.` : ""}`);
