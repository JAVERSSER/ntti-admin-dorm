import { createClient } from "@/lib/supabase/server";
import { SectionBar } from "../setup/section-bar";
import { Card } from "@/components/ui/card";
import { SortableTable } from "@/components/ui/sortable-table";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, ErrorNotice } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { InstitutionFormButton } from "./institution-form";
import { setInstitutionActive, deleteInstitution } from "./actions";
import type { Institution } from "@/lib/types";
import { getT } from "@/i18n/server";


export async function InstitutionsSection() {
  const supabase = await createClient();
  const t = await getT();
  const query = supabase.from("institutions").select("*").order("code");

  const [{ data, error }, residentsRes] = await Promise.all([
    query,
    supabase.from("dorm_residents").select("institution").eq("is_active", true).limit(5000),
  ]);
  const rows = (data ?? []) as Institution[];

  // Current residents per school (residents store the school's code; a typed full name also counts).
  const key = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
  const perSchool = new Map<string, number>();
  for (const r of residentsRes.data ?? []) {
    const k = key(r.institution as string | null);
    if (k) perSchool.set(k, (perSchool.get(k) ?? 0) + 1);
  }
  const students = (inst: Institution) =>
    (perSchool.get(key(inst.code)) ?? 0) + (key(inst.name) !== key(inst.code) ? (perSchool.get(key(inst.name)) ?? 0) : 0);

  return (
    <>
      <SectionBar
        description={t("The schools shown in the “Student at” list on the payment form.")}
        actions={<InstitutionFormButton />}
      />
      {error && <ErrorNotice message={error.message} />}
      <Card>
        {rows.length === 0 ? (
          <EmptyState title={t("No schools found")} description={t("Add a school to get started.")} />
        ) : (
          <SortableTable
            columns={[
              { label: t("Code"), sortable: true, width: "7rem", cellClassName: "font-mono font-semibold text-slate-900" },
              { label: t("Name"), sortable: true },
              { label: t("Total residents"), sortable: true, width: "10rem", noClip: true, className: "text-center", cellClassName: "font-semibold tabular-nums text-slate-900" },
              { label: t("Status"), sortable: true, width: "7rem" },
              { label: t("Actions"), width: "16rem", noClip: true, className: "text-right" },
            ]}
            rows={rows.map((inst) => ({
              key: inst.id,
              values: [inst.code, inst.name, students(inst), inst.is_active],
              cells: [
                inst.code,
                inst.name,
                students(inst),
                <StatusBadge key="s" status={inst.is_active ? "active" : "inactive"} />,
                <div key="a" className="flex justify-end gap-1">
                  <InstitutionFormButton institution={inst} />
                  <ConfirmAction
                    action={setInstitutionActive.bind(null, inst.id, !inst.is_active)}
                    title={t(inst.is_active ? "Deactivate {name}?" : "Activate {name}?", { name: inst.code })}
                    description={
                      inst.is_active
                        ? t("Past payments keep this school name, but it will no longer appear on the payment form.")
                        : t("The school will appear on the payment form again.")
                    }
                    confirmLabel={t(inst.is_active ? "Deactivate" : "Activate")}
                    confirmVariant={inst.is_active ? "danger" : "primary"}
                    variant="ghost"
                  >
                    {t(inst.is_active ? "Deactivate" : "Activate")}
                  </ConfirmAction>
                  <ConfirmAction
                    action={deleteInstitution.bind(null, inst.id)}
                    title={t("Delete {name}?", { name: inst.code })}
                    description={t("This permanently removes it from the list. Past payments and residents keep the name. This cannot be undone.")}
                    confirmLabel={t("Delete")}
                    confirmVariant="danger"
                    variant="ghost"
                  >
                    {t("Delete")}
                  </ConfirmAction>
                </div>,
              ],
            }))}
          />
        )}
      </Card>
    </>
  );
}
