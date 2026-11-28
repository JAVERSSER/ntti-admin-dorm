import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { SortableTable } from "@/components/ui/sortable-table";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, ErrorNotice } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { RoomFormButton } from "./room-form";
import { setRoomActive, deleteRoom } from "./actions";
import type { Room } from "@/lib/types";
import { getT } from "@/i18n/server";


export default async function RoomsPage() {
  const supabase = await createClient();
  const t = await getT();
  const { data, error } = await supabase.from("rooms").select("id, name, is_active, created_at").order("name");
  const rows = (data ?? []) as Room[];

  return (
    <>
      <PageHeader
        title={t("Rooms")}
        description={t("Active rooms appear in the “Room” list on the payment form.")}
        actions={<RoomFormButton />}
      />
      {error && <ErrorNotice message={error.message} />}
      <Card>
        {rows.length === 0 ? (
          <EmptyState title={t("No rooms yet")} description={t("Add the dormitory rooms so residents can choose theirs.")} />
        ) : (
          <SortableTable
            columns={[
              { label: t("Room"), sortable: true, cellClassName: "font-semibold text-slate-900" },
              { label: t("Status"), sortable: true },
              { label: t("Created"), sortable: true },
              { label: t("Actions"), width: "12rem", noClip: true, className: "text-right" },
            ]}
            rows={rows.map((room) => {
              return {
                key: room.id,
                values: [room.name, room.is_active, room.created_at],
                cells: [
                  room.name,
                  <StatusBadge key="s" status={room.is_active ? "active" : "inactive"} />,
                  t.date(formatDate(room.created_at)),
                  <div key="a" className="flex justify-end gap-1">
                    <RoomFormButton room={room} />
                    <ConfirmAction
                      action={setRoomActive.bind(null, room.id, !room.is_active)}
                      title={t(room.is_active ? "Hide room {name}?" : "Show room {name}?", { name: room.name })}
                      description={
                        room.is_active
                          ? t("Past payments keep this room, but it will no longer appear on the payment form.")
                          : t("The room will appear on the payment form again.")
                      }
                      confirmLabel={t(room.is_active ? "Hide" : "Show")}
                      confirmVariant={room.is_active ? "danger" : "primary"}
                      variant="ghost"
                    >
                      {t(room.is_active ? "Hide" : "Show")}
                    </ConfirmAction>
                    <ConfirmAction
                      action={deleteRoom.bind(null, room.id)}
                      title={t("Delete {name}?", { name: room.name })}
                      description={t("This permanently removes it from the list. Past payments and residents keep the name. This cannot be undone.")}
                      confirmLabel={t("Delete")}
                      confirmVariant="danger"
                      variant="ghost"
                    >
                      {t("Delete")}
                    </ConfirmAction>
                  </div>,
                ],
              };
            })}
          />
        )}
      </Card>
    </>
  );
}
