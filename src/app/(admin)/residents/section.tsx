import { createClient } from "@/lib/supabase/server";
import { SectionBar } from "../setup/section-bar";
import { ErrorNotice } from "@/components/ui/empty-state";
import { gradeNames } from "@/lib/grades";
import { degreeNames } from "@/lib/degrees";
import { majorNames } from "@/lib/majors";
import { ResidentFormButton, type ResidentFormOptions } from "./resident-form";
import { UploadButton } from "./upload";
import { residentExamples } from "@/lib/resident-csv";
import { ExportExcelButton, ExportPdfButton } from "./export-pdf-button";
import { ResidentsRoster } from "./roster";
import type { DormResident } from "@/lib/types";
import { getT } from "@/i18n/server";
import { roomHeadIds } from "@/lib/room-heads";

/** Setup → Residents: the student list only (add, edit, move out, delete), no payment information. */
export async function ResidentsSection() {
  const supabase = await createClient();
  const t = await getT();
  const [{ data, error }, roomsRes, schoolsRes, grades, degrees, majors, heads] = await Promise.all([
    supabase.from("dorm_residents").select("*").order("room").order("full_name").limit(2000),
    supabase.from("rooms").select("name, is_active").order("name"),
    supabase.from("institutions").select("code, name, is_active").order("code"),
    gradeNames(supabase, true),
    degreeNames(supabase, true),
    majorNames(supabase, true),
    roomHeadIds(supabase),
  ]);
  const rows = ((data ?? []) as DormResident[]).map((r) => ({ ...r, is_room_head: heads.has(r.id) }));

  // Same choices as the form on the Residents page: active entries of the other Setup lists.
  const formOptions: ResidentFormOptions = {
    rooms: (roomsRes.data ?? []).filter((r) => r.is_active).map((r) => r.name as string),
    degrees,
    majors,
    grades,
    schools: (schoolsRes.data ?? [])
      .filter((s) => s.is_active)
      .map((s) => ({ value: s.code as string, label: `${s.code} — ${s.name}` })),
  };
  // Upload preview: the same two residents as the downloaded sample (first two current residents by room, then name).
  const uploadExamples = residentExamples(rows);
  const rooms = [...new Set([...(roomsRes.data ?? []).map((r) => r.name as string), ...rows.map((r) => r.room)])].sort();

  return (
    <>
      <SectionBar
        description={t("The residents living in the dormitory. Add, edit, move out or delete a resident here.")}
        actions={
          <>
            <ExportExcelButton />
            <ExportPdfButton />
            <UploadButton examples={uploadExamples} />
            <ResidentFormButton options={formOptions} />
          </>
        }
      />
      {error && <ErrorNotice message={error.message} />}
      <ResidentsRoster rows={rows} rooms={rooms} formOptions={formOptions} />
    </>
  );
}
