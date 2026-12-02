import { createClient } from "@/lib/supabase/server";
import { SectionBar } from "../setup/section-bar";
import { Card } from "@/components/ui/card";
import { SortableTable } from "@/components/ui/sortable-table";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, ErrorNotice } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { MajorFormButton } from "./major-form";
import { moveMajor, setMajorActive, deleteMajor } from "./actions";
import { MoveButtons } from "@/components/ui/move-buttons";
import type { Major } from "@/lib/types";
import { getT } from "@/i18n/server";
import { residentCounts } from "@/lib/resident-counts";


export async function MajorsSection() {
  const supabase = await createClient();
  const t = await getT();
  const [{ data, error }, total] = await Promise.all([
    supabase.from("majors").select("id, name, sort_order, is_active, created_at").order("sort_order").order("name"),
    residentCounts(supabase, "major"),
  ]);
  const rows = (data ?? []) as Major[];

  return (
    <>
      <SectionBar
        description={t("Active majors appear in the “Major” list on the resident form, in this order.")}
        actions={<MajorFormButton />}
      />
      {error && <ErrorNotice message={error.message} />}
      <Card>
        {rows.length === 0 ? (
          <EmptyState title={t("No majors yet")} description={t("Add majors such as Information Technology to pick from on the resident form.")} />
        ) : (
          <SortableTable
            columns={[
              { label: t("Order"), sortable: true, width: "8rem", noClip: true },
              { label: t("Major"), sortable: true, cellClassName: "font-semibold text-slate-900" },
              { label: t("Total students"), sortable: true, width: "10rem", noClip: true, className: "text-center", cellClassName: "font-semibold tabular-nums text-slate-900" },
              { label: t("Status"), sortable: true, width: "7rem" },
              { label: t("Actions"), width: "12rem", noClip: true, className: "text-right" },
            ]}
            rows={rows.map((d, i) => ({
              key: d.id,
              values: [i, d.name, total(d.name), d.is_active],
              cells: [
                <MoveButtons key="o" position={i + 1} first={i === 0} last={i === rows.length - 1} onMove={moveMajor.bind(null, d.id)} />,
                d.name,
                total(d.name),
                <StatusBadge key="s" status={d.is_active ? "active" : "inactive"} />,
                <div key="a" className="flex justify-end gap-1">
                  <MajorFormButton major={d} />
                  <ConfirmAction
                    action={setMajorActive.bind(null, d.id, !d.is_active)}
                    title={t(d.is_active ? "Hide major {name}?" : "Show major {name}?", { name: d.name })}
                    description={
                      d.is_active
                        ? t("Residents keep this major, but it will no longer be suggested on the resident form.")
                        : t("The major will be suggested on the resident form again.")
                    }
                    confirmLabel={t(d.is_active ? "Hide" : "Show")}
                    confirmVariant={d.is_active ? "danger" : "primary"}
                    variant="ghost"
                  >
                    {t(d.is_active ? "Hide" : "Show")}
                  </ConfirmAction>
                  <ConfirmAction
                    action={deleteMajor.bind(null, d.id)}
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
