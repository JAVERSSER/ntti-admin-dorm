"use client";

import { useState } from "react";
import Link from "next/link";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useT } from "@/i18n/client";

export interface RoomPerson {
  id: string;
  full_name: string;
  phone?: string | null;
  degree: string | null;
  major: string | null;
  grade: string | null;
  institution: string | null;
  note: string | null;
}

export function RoomPeopleButton({ room, people }: { room: string; people: RoomPerson[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} disabled={people.length === 0}>
        <Users className="h-3.5 w-3.5" />
        {people.length === 0 ? t("Empty") : t(people.length === 1 ? "{n} person" : "{n} people", { n: people.length })}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t("Room {room}", { room })}
        description={t("{n} living here", { n: people.length })}
        size="lg"
        footer={
          <>
            <Link
              href={`/residents?room=${encodeURIComponent(room)}`}
              className="inline-flex items-center rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              {t("Open in Residents")}
            </Link>
            <Button variant="secondary" onClick={() => setOpen(false)}>{t("Close")}</Button>
          </>
        }
      >
        <ul className="divide-y divide-slate-100">
          {people.map((p, i) => {
            const detail = [p.degree, p.major, p.grade].filter(Boolean).join(" · ");
            return (
              <li key={p.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 gap-3">
                  <span className="mt-0.5 w-5 shrink-0 text-right text-xs text-slate-400">{i + 1}</span>
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900">{p.full_name}</div>
                    {p.phone && (
                      <a href={`tel:${p.phone.replace(/[^0-9+]/g, "")}`} className="text-xs tabular-nums text-blue-600 hover:underline">
                        {p.phone}
                      </a>
                    )}
                    {(detail || p.institution) && (
                      <div className="text-xs text-slate-500">{[detail, p.institution].filter(Boolean).join(" — ")}</div>
                    )}
                    {p.note && <div className="text-xs italic text-slate-400">{p.note}</div>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </Modal>
    </>
  );
}
