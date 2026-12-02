import { createClient } from "@/lib/supabase/server";
import { SectionBar } from "../setup/section-bar";
import { Card } from "@/components/ui/card";
import { SortableTable } from "@/components/ui/sortable-table";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, ErrorNotice } from "@/components/ui/empty-state";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { RoomFormButton } from "./room-form";
import { setRoomActive, deleteRoom } from "./actions";
import type { Room } from "@/lib/types";
import { getT } from "@/i18n/server";
import { residentCounts } from "@/lib/resident-counts";


export async function RoomsSection() {
  const supabase = await createClient();
  const t = await getT();
  // The phone column comes from the room phone migration; until it is run, load the rooms without it.
  const loadRooms = async () => {
    const res = await supabase.from("rooms").select("id, name, phone, is_active, created_at").order("name");
    return res.error ? supabase.from("rooms").select("id, name, is_active, created_at").order("name") : res;
  };
  const [{ data, error }, total] = await Promise.all([loadRooms(), residentCounts(supabase, "room")]);
  const rows = (data ?? []) as unknown as Room[];

  return (
    <>
      <SectionBar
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
              { label: t("Phone"), sortable: true, width: "10rem", cellClassName: "tabular-nums" },
              { label: t("Total students"), sortable: true, width: "10rem", noClip: true, className: "text-center", cellClassName: "font-semibold tabular-nums text-slate-900" },
              { label: t("Status"), sortable: true, width: "7rem" },
              { label: t("Actions"), width: "12rem", noClip: true, className: "text-right" },
            ]}
            rows={rows.map((room) => {
              return {
                key: room.id,
                values: [room.name, room.phone, total(room.name), room.is_active],
                cells: [
                  room.name,
                  room.phone ? (
                    <a key="ph" href={`tel:${room.phone.replace(/[^0-9+]/g, "")}`} className="text-blue-600 hover:underline">
                      {room.phone}
                    </a>
                  ) : (
                    "—"
                  ),
                  total(room.name),
                  <StatusBadge key="s" status={room.is_active ? "active" : "inactive"} />,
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
