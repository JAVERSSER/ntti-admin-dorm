#!/usr/bin/env node
/**
 * Add the students from the paper list "បញ្ជីរាយនាមនិស្សិតស្នាក់នៅ ឆ្នាំសិក្សាថ្មី ២០២៧" who are not in the database yet.
 *
 *   node --env-file=.env.local scripts/import-residents-2027.mjs                 (dry run: shows what would change)
 *   node --env-file=.env.local scripts/import-residents-2027.mjs --yes           (actually write)
 *   node --env-file=.env.local scripts/import-residents-2027.mjs --yes --add-similar
 *        also add students whose name is only *similar* to someone already in that room
 *        (by default they are listed as "possible spelling difference" and skipped)
 *   node --env-file=.env.local scripts/import-residents-2027.mjs --yes --update
 *        for students already in the database (same or similar name), REPLACE grade and school with the
 *        paper's values (new academic year). Names are never renamed: payments are matched by name.
 *   node --env-file=.env.local scripts/import-residents-2027.mjs --yes --move
 *        a student found in a *different* room (and not listed in that room on paper) is moved to the paper's room
 *
 * Nothing is deleted. For a student who already exists (same room + same name), only an EMPTY
 * grade or school is filled in from the list; existing values are never overwritten.
 * Missing rooms, grades and schools are added to their list pages too.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
  process.exit(1);
}
const WRITE = process.argv.includes("--yes");
const ADD_SIMILAR = process.argv.includes("--add-similar");
const MOVE = process.argv.includes("--move");
const UPDATE = process.argv.includes("--update");
const supabase = createClient(url, key, { auth: { persistSession: false } });

// Grade shorthands: a number = "Year N" (រៀនឆ្នាំទីN); null = not written on the list (…..).
const SHORT = "វគ្គខ្លី"; // រៀនវគ្គខ្លី
const DONE = "រៀនចប់";
const CAR = "រៀនរថយន្ត";

/** Schools not on the Schools page yet, by the code stored on residents. */
const NEW_SCHOOLS = { TTI: "TTI", NETE: "NETE", ACE: "ACE Cambodia" };

// [name, school code or null, grade]
const LIST = {
  "403": [
    ["សុត សុខមាន", "ITI", 3], ["យ៉ោន ស្រីនុត", "ITI", 3], ["ស៊ីម ស្រីពី", "NTTI", 3], ["ស្តំ ស្រីនិច", "NTTI", 3],
    ["អាន ធារ៉ា", "PPI", 3], ["ភា ធាវី", "ITI", 3], ["រឿន ស៊ីណែត", "ITI", 2],
  ],
  "404": [
    ["ភឿន ម៉ាលីន", "NTTI", 3], ["ឆន ចីន្ទកញ្ញា", "ITI", 1], ["ឆាំ ករិណា", "ITI", 1], ["មាន ឆៃយ៉ា", "ITI", 1],
    ["ផាន សុភារ៉ា", "ITI", 1], ["វង្ស សុងីម", "TTI", 1], ["អ៊ុន ទេវី", "PPI", 1], ["អ៊ិន ស្រីមាន", "PPI", 4],
    ["នន ស្រីណៃត", "PPI", 3], ["តាត គីមសុភាតា", "PPI", 2], ["សាប ឆេងហ៊ាង", "PPI", 4],
  ],
  "402": [
    ["ដួង ពេជ្រធីតា", "PPI", 1], ["ជុ ចន្ធូ", "NIEI", SHORT], ["ឆាយ រតនៈ", "NIEI", 1], ["សុត សុខមាន", "NIEI", 4],
    ["ជុំ សុភ័ក្រ", "NIEI", SHORT], ["អាត លីហួរ", "NTTI", 3], ["សុះ លីសា", "NIEI", 2], ["គ្រុយ ម៉ារីយ៉ា", "NIEI", SHORT],
    ["អ៊ុស សៃយ៉ាក់", "NTTI", 3], ["ខន លីដា", "NIEI", 4],
  ],
  "406": [
    ["ជ្រឹង សូថានី", "NIEI", 3], ["ជ្រឹង សូថាន្នា", "NIEI", 3], ["អែក នុតសារ៉ា", "NIEI", 2], ["ឈួន សុធារី", "NIEI", "C1"],
    ["ជួន ចន្ទ្រា", "NIEI", 3], ["ធី លឹមហាក់", "NIEI", 3], ["ជាន រដ្ឋធី", "NTTI", 3], ["ធី ធិណា", "NTTI", 3],
    ["វិចិត្រ ម៉ាលីណា", "NTTI", 3], ["ស៊ុន លីតា", "NIEI", 2],
  ],
  "405": [
    ["វ៉ាន់ ភត្រា", "NTTI", DONE], ["ហឿយ ចាន់ថន", "NTTI", 2], ["ភួម សូភា", "NTTI", 3], ["ចេង លីហេង", "NTTI", 4],
    ["ថី សម្ភ័ស", "NTTI", 3], ["ឆេន ស៊ីណាក់", "NTTI", 3], ["សឿត តូនបូនីគង់", "NTTI", 2], ["ស៊ា បញ្ញា", "NTTI", DONE],
    ["ចាន់ ស្រីពេជ", "NTTI", 3], ["សុំ សុវណ្ណលក្ខិណា", "NTTI", 1], ["ស៊ីម មករា", "NTTI", 3], ["ហុង វរលក្ខណ៍", "NTTI", 3],
    ["សុវណ្ណ ចាន់រ៉ា", "NTTI", DONE],
  ],
  "301": [
    ["ប៉េង ប៉ោះ", "ITI", "C1"], ["សឿន តុលា", "ITI", 1], ["ថេត សុវណ្ណរាជ", "ITI", 1], ["ឆេន វឌ្ឍនា", "ITI", 1],
    ["ប៊ិន សំអាត", "ITI", 1], ["ច្រឹង ពិសិដ្ឋ", "NTTI", 1], ["អ៊ាង វណ្ណៈ", "NTTI", 1], ["ជា ថាវ", "NIEI", 3],
    ["មឿន ម៉ានីល", "NTTI", 2], ["នឿន ប៊ុនណាក់", "NTTI", 3], ["ឆន ឆេនលី", "NTTI", 1], ["ដុំ វណ្ណដា", "NTTI", 1],
    ["ណៃ រ៉ានុ", "ITI", CAR],
  ],
  "302": [
    ["លាប ទិញលិក", "NTTI", 1], ["កូយ ខេមរិន", "ITI", 1], ["ខួច ឃីម", "ITI", 1], ["ឡោ បូរី", "ITI", 1],
    ["អ៊ាន មករា", "ITI", 1], ["ម៉ក់ សុខាត់", "ITI", 1], ["ឈន ប៊ុនរ៉េត", "ITI", 1], ["ម៉ិក បូរ៉ា", "ITI", 1],
    ["ឡូញ លាវ", "ITI", 1], ["ឡាយ គឹមឡន", "ITI", 1], ["នី សុខណាប", "ITI", 1], ["ឈឿម សុគុន", "NTTI", 1],
    ["ភុំ វិបុល", "ITI", 1], ["ឈឿន លីហៀង", "ITI", 1], ["ភាព សុភានិត", "ITI", 1], ["យ៉ែម សុកយ៉ាន", "ITI", 1],
  ],
  "303": [
    ["ប៊ីវ បី", "ITI", 4], ["ឆន ឆៃយ៉ា", "ITI", 4], ["លឹម ស៊ីដេត", "ITI", 2], ["ដាយ ចាន់ឌី", "ITI", 2],
    ["ងួន សុខនឹម", "ITI", "C1"], ["ឃិន ផានិត", "ITI", "C1"], ["ភី រដ្ឋា", "ITI", "C1"], ["សារត្ន សារ៉ាត់", "ITI", 1],
    ["វៀន ឆាលី", "ITI", 4], ["ច័ន្ទា ពុទ្ធិឧកញ្ញា", "ITI", 2], ["ឈួន ភារម្យ", "ITI", 3], ["គីម ចម្រើន", "ITI", 4],
    ["ឆេន ភក្តី", "ITI", 4], ["ងួ សុជាតា", "ITI", "C1"],
  ],
  "304": [
    ["ឆន ប្រាក់ឈុនឆាង", "ITI", 2], ["ថុន ថាង", "ITI", 4], ["គាន លឹមហាក់", "ITI", 2], ["នី ចាន់ណា", "ITI", 2],
    ["ភោគ ពិសិទ្ធ", "ITI", 2], ["សុផា លីហាំង", "ITI", 2], ["ទុយ រិទ្ធី", "ITI", 2], ["អ៊ី ស៊េន", "ITI", 3],
    ["ម៉ាន់ នីម៉ូត", "NTTI", 3], ["សារ៉ាត់ វឌ្ឍនា", "ITI", 1], ["ធីម ម៉េងឃ័ង", "ITI", 2], ["ហេង ធីឬទ្ធិ", "NTTI", 3],
    ["រឿន សីហា", "NTTI", 1], ["លី គិតម៉េង", "PPI", 1], ["ម៉ៅ សាមុត", "ITI", 2], ["នាក់ ប៉ាត់", "ITI", 2],
  ],
  "305": [
    ["សឿន ឆវ័ន្ត", "ITI", 4], ["ឆន ជាលី", "NTTI", 3], ["ព្រឹម សូរិយា", "ITI", 2], ["សុវណ្ណមុនី សុខលាប", "ITI", 4],
    ["អ៊ួង ចាន់ត្រឿន", "ITI", 4], ["ឃឹម រស្មី", "ITI", 3], ["សួន លីហៀង", "ITI", 2], ["រ៉ុម សេងហ៊ុយ", "ITI", 2],
    ["អ៊ុល គីមធៀន", "ITI", 2], ["អឿន ចាន់នី", "ITI", 2], ["យ៉េន សុខរាជ្រ", "NTTI", 3], ["ឆឹត បូរមី", "NTTI", 4],
    ["ភាង ម៉េងសៀ", "NTTI", 3], ["អឹម វិបុល", "PPI", 3],
  ],
  "306": [
    ["វ៉ា រ៉ាយូ", "NTTI", 3], ["ឈន វត្ថា", "ITI", 1], ["ពាង ហុងគ្រី", "PPI", 4], ["ពាង ចក", "NIEI", 2],
    ["ម៉ៅ គឹមលៀង", "NTTI", 2], ["គា សៀវ", "NIEI", 2], ["ស៊ឹម បញ្ញា", "NIEI", 2], ["ខន នាង", null, 1],
    ["ស៊ឹម ម៉េងហ៊", "PPI", "C1"], ["យ៉េ ភីអេ", "PPI", 2], ["វ៉ៃ សង្វាត", "NTTI", 3], ["យ៉ោន គឹមយ៉ុង", "ITI", 1],
    ["រ៉ួន ភារម្យ", "NTTI", 2], ["ភ័ក្រ ស៊ីឌឿន", "PPI", 2],
  ],
  "307": [
    ["រើន សារ៉ុម", "ITI", 1], ["នាម ខាវី", "ITI", 1], ["ខុម ចាន់ពៅ", "ITI", 1], ["ឡេន ណាប៉ិន", "ITI", 1],
    ["សួង សុភាវ័ន្ត", "ITI", 1], ["ឈាវ វិឈាន", "ITI", 1], ["ឈាប ណាំឈៀវ", "ITI", 1], ["ដារ៉ា កិត្យាពណ្ណរិទ្ធិ", "ITI", 1],
    ["ចេង ច័ន្ទ", "ITI", 1], ["អាន សុឃេន", "ITI", 1], ["សែត សិរីរតនៈ", "ITI", 1], ["យ៉ន វត្តី", "ITI", 1],
  ],
  "201": [
    ["អឿន នីន", "NIEI", 3], ["អឿន រក្សា", "NIEI", 1], ["ជួន ប៊ុន្នី", "NTTI", 3], ["គឿន ចិត្រា", "NTTI", 1],
    ["គង់ បញ្ញា", "NTTI", 3], ["ម៉ៅ ភារុន", "ITI", 4], ["ស៊ីម គឹមសុង", "NTTI", 1], ["កាំង សុវណ្ណា", "NIEI", 2],
    ["យ៉ែម រតនា", "NIEI", 2], ["អ៊ាន សៅនី", "NIEI", 2], ["ឈួយ សុវី", "NTTI", 1], ["ខុត ឈៀងឃុន", "NTTI", 3],
    ["ស៊ីម ស៊ីវអាន", "ACE", 1], ["ស៊ិប លានស៊ីង", "ITI", 1],
  ],
  "202": [
    ["នឿន ផានិត", "NTTI", 3], ["ភើយ មិញ", "NIEI", 2], ["រិទ្ធ បញ្ញា", "NIEI", 2], ["គ្រុយ តុងហាន់", "NIEI", 2],
    ["គាត លីហ័រ", "ITI", 1], ["អុក តាំងអូន", "NIEI", 2], ["នូ ស្រស់", "NIEI", 2], ["អង អ៊ី", "NIEI", 2],
    ["ស៊ីណាត សុធន", "NIEI", 2], ["ថុន សេងលី", "NIEI", 2], ["សឿន ជីវ័ន្ត", "NIEI", 2], ["ប៊ុត ចន្ថា", "NIEI", 3],
  ],
  "203": [
    ["សឿន វង់ថៃ", "ITI", 4], ["ម៉ាក់ សាមុន", "ITI", 2], ["ថុន វិច្ឆិកា", "ITI", 2], ["រឹម សុវណ្ណរាជ", "ITI", "C2"],
    ["ថន សុខមាន", "ITI", 3], ["អាង តុលា", "ITI", 2], ["នឿន ណុន", "ITI", 2], ["អូន ស៊ីឌីន", "ITI", 2],
    ["ខិក ឈិត", "ITI", 2], ["សុង សេងជួរ", "ITI", 2], ["អាំ មករា", "ITI", 4], ["រឿន ភក្ដី", "NTTI", 4],
    ["ចាន់ ដារាវិត", "NTTI", 3],
  ],
  "204": [
    ["ថៃ ហាក់វត្ថា", "ITI", 4], ["គឹមហុង លីហ័រ", "ITI", 2], ["រឿន ផាប់", "NTTI", 3], ["ហុង ហ៊ាត", "NTTI", 3],
    ["ចាវ សុខឌី", "ITI", "C1"], ["ជា ជឿន", "NTTI", 2], ["ជា ជាតិ", "ITI", 2], ["គូគ សុខកេង", "ITI", 3],
    ["ស៊ាន ភារិទ្ធិ", "ITI", "C1"],
  ],
  "205": [
    ["ភឿន សុវណ្ណតារា", "PPI", "C1"], ["អាត ជឹងប៉ាវ", "NETE", 4], ["នី ចំណាន", "PPI", 5], ["សេរី វឌ្ឍណៈ", "PPI", 3],
    ["តាំង យូរហេង", "PPI", 3],
  ],
  "206": [
    ["អំ ចិនឡុង", "PPI", 5], ["ប្រុស ឌីណាល់", null, null], ["នុត ចាងជាឈីញ", "ITI", 1], ["ណេន សុខជាតិ", "ITI", 1],
    ["អ៊ួន សេងហ៊ាង", "ITI", null], ["ហេង សម្បត្តិ", "NTTI", 1], ["មុន វត្តនា", "PPI", 5], ["មុន រ៉ាវុធ", "ITI", 1],
    ["យិ កុសល", "PPI", 3],
  ],
  "207": [
    ["សុក វីសាល", "NTTI", null], ["ពេជ្រ ពុទ្ធិស័ក្ត", "NTTI", null], ["ជឹម គាថា", "NTTI", null], ["ខឿន សីមា", "NTTI", null],
    ["ណេន សុខជា", "NTTI", null], ["ខឹមឡុង សិញ", "NTTI", null], ["នូ ឡែន", "NTTI", null], ["ញ៉ាល់ ប៉ាន់ថា", "NTTI", null],
    ["ស៊ីម ឌីណា", "NTTI", null], ["វុធ រតនៈ", "NTTI", null], ["ឆាន់ មុន្នី", "NTTI", null], ["រីម ហេងតារា", "NTTI", null],
  ],
  "401": [
    ["ហ៊ុច ស្រីនីត", "ITI", 1], ["ម៉ៅ ស្រីចម", "NIEI", "C1"], ["អឿន សុភាវត្តី", "ITI", 1], ["ប្រុស រដ្ឋា", "NIEI", 1],
    ["បូ ធារ៉ា", "NIEI", "C2"], ["សៀង សៅរិត", "NIEI", 2], ["សោម សុភិន", "ITI", 3], ["សំបឿន ស្រីណា", "NIEI", 3],
    ["វី ដារ៉ា", "NIEI", "C1"], ["ហ៊ឹម ស្រីលាភ", "NTTI", 3], ["រ៉ាត ភិម", "NTTI", 3], ["ហួយ ស្រីខែ", "NIEI", 1],
    ["សួង ស្រីនាង", "NIEI", 1], ["ជាប ដាលីន", "NIEI", 1], ["ជុំ សុវណ្ណរចនា", "NIEI", 2],
  ],
};

// ---------------------------------------------------------------------------

/** Same normalisation as the app (src/lib/match.ts nameKey): spaces, zero-width chars and dots ignored. */
const nameKey = (s) =>
  s.normalize("NFC").replace(/^\s*(ឈ្មោះ|ឈ្នោះ)\s*[:：]?/, "").replace(/[\s​-‍﻿.]/g, "").toLowerCase();
const lc = (s) => s.trim().toLowerCase();

function gradeName(g) {
  if (g === null || g === undefined) return null;
  if (typeof g === "number") return `Year ${g}`;
  if (g === CAR) return null; // stored as the major instead (see below)
  return g;
}

/** Edit distance (by code point), for spotting the same student spelled a little differently. */
function distance(a, b) {
  const x = [...a], y = [...b];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[y.length];
}

const wanted = Object.entries(LIST).flatMap(([room, rows]) =>
  rows.map(([name, school, grade]) => ({
    room,
    full_name: name.normalize("NFC").trim(),
    institution: school,
    grade: gradeName(grade),
    major: grade === CAR ? "រថយន្ត" : null,
  })),
);

const { data: existing, error: readErr } = await supabase.from("dorm_residents").select("id, room, full_name, grade, institution, major, is_active").limit(5000);
if (readErr) throw new Error(`Read residents: ${readErr.message}`);

const inRoom = new Map(); // room → residents
for (const r of existing) (inRoom.get(lc(r.room)) ?? inRoom.set(lc(r.room), []).get(lc(r.room))).push(r);
const paperKeys = new Set(wanted.map((w) => `${lc(w.room)}|${nameKey(w.full_name)}`));

const inserts = [], fills = [], similar = [], otherRoom = [], moves = [];
const matchedIds = new Set();

/** Fill empty grade/school/major from the paper; with --update also replace a different grade/school. */
function planFill(row, w) {
  const patch = {};
  if (w.grade && (UPDATE ? row.grade !== w.grade : !row.grade)) patch.grade = w.grade;
  if (w.institution && (UPDATE ? row.institution !== w.institution : !row.institution)) patch.institution = w.institution;
  if (!row.major && w.major) patch.major = w.major;
  if (Object.keys(patch).length) fills.push({ id: row.id, who: `${w.room} ${row.full_name}`, before: { grade: row.grade, institution: row.institution }, patch });
}

for (const w of wanted) {
  const k = nameKey(w.full_name);
  const roomList = inRoom.get(lc(w.room)) ?? [];
  const exact = roomList.find((r) => nameKey(r.full_name) === k);
  if (exact) {
    matchedIds.add(exact.id);
    planFill(exact, w);
    continue;
  }
  // Allow ~1 difference per 5 letters (at least 2): Khmer spellings vary (ឹ/ី, ុ/ៈ, ញ្ញ/ញ៉ …).
  const near = roomList.find((r) => !matchedIds.has(r.id) && k.length >= 4 && distance(nameKey(r.full_name), k) <= Math.max(2, Math.floor(k.length / 5)));
  if (near && !ADD_SIMILAR) {
    matchedIds.add(near.id);
    similar.push(`${w.room}: paper "${w.full_name}"  ~  database "${near.full_name}"`);
    planFill(near, w);
    continue;
  }
  // Same name in another room that the paper does not list there: probably moved.
  const elsewhere = existing.find(
    (r) => lc(r.room) !== lc(w.room) && nameKey(r.full_name) === k && !paperKeys.has(`${lc(r.room)}|${k}`),
  );
  if (elsewhere) {
    matchedIds.add(elsewhere.id);
    if (MOVE) moves.push({ id: elsewhere.id, who: elsewhere.full_name, from: elsewhere.room, to: w.room });
    else otherRoom.push(`"${w.full_name}": paper room ${w.room}, database room ${elsewhere.room}`);
    continue;
  }
  inserts.push(w);
}

const notOnPaper = existing.filter((r) => r.is_active && !matchedIds.has(r.id));

console.log(`Students on the paper list: ${wanted.length}`);
console.log(`Residents in the database:  ${existing.length}`);
console.log(`\n== Will ADD (${inserts.length}) ==`);
for (const r of inserts) console.log(`  ${r.room}  ${r.full_name}  ·  ${r.institution ?? "—"}  ·  ${r.grade ?? r.major ?? "—"}`);
console.log(`\n== Will ${UPDATE ? "set" : "fill empty"} grade/school (${fills.length}) ==`);
for (const f of fills) console.log(`  ${f.who}  ${JSON.stringify(f.before)}  →  ${JSON.stringify(f.patch)}`);
if (moves.length) {
  console.log(`\n== Will MOVE to the paper's room (${moves.length}) ==`);
  for (const m of moves) console.log(`  ${m.who}: ${m.from} → ${m.to}`);
}
console.log(`\n== Skipped: possible spelling difference (${similar.length}) — fix the name in the app, or re-run with --add-similar ==`);
for (const s of similar) console.log(`  ${s}`);
console.log(`\n== Skipped: same name in another room (${otherRoom.length}) — re-run with --move to move them ==`);
for (const s of otherRoom) console.log(`  ${s}`);
console.log(`\n== In the database but NOT on the paper list (${notOnPaper.length}) — not changed; mark as moved out in the app if they left ==`);
for (const r of notOnPaper) console.log(`  ${r.room}  ${r.full_name}`);

if (!WRITE) {
  console.log("\nDry run: nothing was written. Re-run with --yes to apply.");
  process.exit(0);
}

// --- Lists: rooms, grades, schools used by the new rows -----------------------
async function addMissing(table, names, ordered) {
  const want = new Map();
  for (const n of names) if (n && !want.has(lc(n))) want.set(lc(n), n);
  if (!want.size) return 0;
  const { data, error } = await supabase.from(table).select(ordered ? "name, sort_order" : "name");
  if (error) throw new Error(`Read ${table}: ${error.message}`);
  for (const r of data) want.delete(lc(r.name));
  if (!want.size) return 0;
  let next = ordered ? Math.max(0, ...data.map((r) => r.sort_order ?? 0)) + 10 : 0;
  const rows = [...want.values()].map((name) => (ordered ? { name, sort_order: (next += 10) - 10 } : { name }));
  const { error: insErr } = await supabase.from(table).insert(rows);
  if (insErr) throw new Error(`Add to ${table}: ${insErr.message}`);
  return rows.length;
}

const used = [...inserts, ...fills.map((f) => f.patch), ...moves.map((m) => ({ room: m.to }))];
const addedRooms = await addMissing("rooms", used.map((r) => r.room), false);
const addedGrades = await addMissing("grades", used.map((r) => r.grade), true);
const addedMajors = await addMissing("majors", used.map((r) => r.major), true).catch(() => 0);

const { data: schools, error: schErr } = await supabase.from("institutions").select("code");
if (schErr) throw new Error(`Read institutions: ${schErr.message}`);
const haveCodes = new Set(schools.map((s) => s.code));
const newSchools = [...new Set(used.map((r) => r.institution).filter((c) => c && !haveCodes.has(c)))].map((code) => ({ code, name: NEW_SCHOOLS[code] ?? code }));
if (newSchools.length) {
  const { error } = await supabase.from("institutions").insert(newSchools);
  if (error) throw new Error(`Add schools: ${error.message}`);
}

// --- Residents ---------------------------------------------------------------
for (let i = 0; i < inserts.length; i += 200) {
  const { error } = await supabase.from("dorm_residents").insert(inserts.slice(i, i + 200));
  if (error) throw new Error(`Add residents: ${error.message}`);
}
for (const f of fills) {
  const { error } = await supabase.from("dorm_residents").update(f.patch).eq("id", f.id);
  if (error) throw new Error(`Update ${f.who}: ${error.message}`);
}
for (const m of moves) {
  const { error } = await supabase.from("dorm_residents").update({ room: m.to, is_active: true }).eq("id", m.id);
  if (error) throw new Error(`Move ${m.who}: ${error.message}`);
}

console.log(
  `\nDone. Added ${inserts.length} resident(s), filled ${fills.length}, moved ${moves.length}. ` +
    `New rooms: ${addedRooms}, grades: ${addedGrades}, majors: ${addedMajors}, schools: ${newSchools.length}.`,
);
