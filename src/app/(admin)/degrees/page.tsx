import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { SortableTable } from "@/components/ui/sortable-table";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, ErrorNotice } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { DegreeFormButton } from "./degree-form";
import { moveDegree, setDegreeActive, deleteDegree } from "./actions";
import { MoveButtons } from "@/components/ui/move-buttons";
import type { Degree } from "@/lib/types";
import { getT } from "@/i18n/server";


export default async function DegreesPage() {
  const supabase = await createClient();
  const t = await getT();
  const { data, error } = await supabase.from("degrees").select("id, name, sort_order, is_active, created_at").order("sort_order").order("name");
  const rows = (data ?? []) as Degree[];

  return (
    <>
      <PageHeader
        title={t("Degrees")}
        description={t("Active degrees appear in the “Degree” list on the resident form, in this order.")}
        actions={<DegreeFormButton />}
      />
      {error && <ErrorNotice message={error.message} />}
      <Card>
        {rows.length === 0 ? (
          <EmptyState title={t("No degrees yet")} description={t("Add degrees such as Bachelor's degree or C1 to pick from on the resident form.")} />
        ) : (
          <SortableTable
            columns={[
              { label: t("Order"), sortable: true, width: "8rem", noClip: true },
              { label: t("Degree"), sortable: true, cellClassName: "font-semibold text-slate-900" },
              { label: t("Status"), sortable: true },
              { label: t("Actions"), width: "12rem", noClip: true, className: "text-right" },
            ]}
            rows={rows.map((d, i) => ({
              key: d.id,
              values: [i, d.name, d.is_active],
              cells: [
                <MoveButtons key="o" position={i + 1} first={i === 0} last={i === rows.length - 1} onMove={moveDegree.bind(null, d.id)} />,
                d.name,
                <StatusBadge key="s" status={d.is_active ? "active" : "inactive"} />,
                <div key="a" className="flex justify-end gap-1">
                  <DegreeFormButton degree={d} />
                  <ConfirmAction
                    action={setDegreeActive.bind(null, d.id, !d.is_active)}
                    title={t(d.is_active ? "Hide degree {name}?" : "Show degree {name}?", { name: d.name })}
                    description={
                      d.is_active
                        ? t("Residents keep this degree, but it will no longer be suggested on the resident form.")
                        : t("The degree will be suggested on the resident form again.")
                    }
                    confirmLabel={t(d.is_active ? "Hide" : "Show")}
                    confirmVariant={d.is_active ? "danger" : "primary"}
                    variant="ghost"
                  >
                    {t(d.is_active ? "Hide" : "Show")}
                  </ConfirmAction>
                  <ConfirmAction
                    action={deleteDegree.bind(null, d.id)}
                    title={t("Delete {name}?", { name: d.name })}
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
