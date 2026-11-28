import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { SortableTable } from "@/components/ui/sortable-table";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, ErrorNotice } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { GradeFormButton } from "./grade-form";
import { moveGrade, setGradeActive, deleteGrade } from "./actions";
import { MoveButtons } from "@/components/ui/move-buttons";
import type { Grade } from "@/lib/types";
import { getT } from "@/i18n/server";


export default async function GradesPage() {
  const supabase = await createClient();
  const t = await getT();
  const { data, error } = await supabase.from("grades").select("id, name, sort_order, is_active, created_at").order("sort_order").order("name");
  const rows = (data ?? []) as Grade[];

  return (
    <>
      <PageHeader
        title={t("Grades")}
        description={t("Active grades appear in the “Grade” list on the payment form, in this order.")}
        actions={<GradeFormButton />}
      />
      {error && <ErrorNotice message={error.message} />}
      <Card>
        {rows.length === 0 ? (
          <EmptyState title={t("No grades yet")} description={t("Add grades such as Year 1 or C1 so residents can choose theirs.")} />
        ) : (
          <SortableTable
            columns={[
              { label: t("Order"), sortable: true, width: "8rem", noClip: true },
              { label: t("Grade"), sortable: true, cellClassName: "font-semibold text-slate-900" },
              { label: t("Status"), sortable: true },
              { label: t("Actions"), width: "12rem", noClip: true, className: "text-right" },
            ]}
            rows={rows.map((g, i) => ({
              key: g.id,
              values: [i, g.name, g.is_active],
              cells: [
                <MoveButtons key="o" position={i + 1} first={i === 0} last={i === rows.length - 1} onMove={moveGrade.bind(null, g.id)} />,
                g.name,
                <StatusBadge key="s" status={g.is_active ? "active" : "inactive"} />,
                <div key="a" className="flex justify-end gap-1">
                  <GradeFormButton grade={g} />
                  <ConfirmAction
                    action={setGradeActive.bind(null, g.id, !g.is_active)}
                    title={t(g.is_active ? "Hide grade {name}?" : "Show grade {name}?", { name: g.name })}
                    description={
                      g.is_active
                        ? t("Past payments keep this grade, but it will no longer appear on the payment form.")
                        : t("The grade will appear on the payment form again.")
                    }
                    confirmLabel={t(g.is_active ? "Hide" : "Show")}
                    confirmVariant={g.is_active ? "danger" : "primary"}
                    variant="ghost"
                  >
                    {t(g.is_active ? "Hide" : "Show")}
                  </ConfirmAction>
                  <ConfirmAction
                    action={deleteGrade.bind(null, g.id)}
                    title={t("Delete {name}?", { name: g.name })}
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
