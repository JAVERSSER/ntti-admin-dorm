"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import { ChevronDown, LogOut, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { signOut } from "@/app/login/actions";
import { useT } from "@/i18n/client";

/** Profile avatar that opens a menu with Settings and Log out (log out asks "Are you sure?" first). */
export function ProfileMenu({
  admin,
  initials,
}: {
  admin: { name: string; email: string; role: string };
  initials: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const t = useT();
  const roleLabel = t(admin.role === "super_admin" ? "Super admin" : "Administrator");

  // Close the menu on outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className="flex items-center gap-3 rounded-lg px-2 py-1 hover:bg-slate-50"
      >
        <div className="hidden text-right sm:block">
          <p className="text-sm font-medium text-slate-900">{admin.name}</p>
          <p className="text-xs text-slate-500">{roleLabel}</p>
        </div>
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
          {initials}
        </span>
        <ChevronDown className="hidden h-4 w-4 text-slate-400 sm:block" />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-lg border border-slate-200 bg-surface shadow-lg"
        >
          <div className="border-b border-slate-200 px-4 py-3">
            <p className="truncate text-sm font-medium text-slate-900">{admin.name}</p>
            <p className="truncate text-xs text-slate-500">{admin.email}</p>
          </div>
          <div className="p-1">
            <Link
              href="/settings"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
            >
              <Settings className="h-4 w-4" />
              {t("Settings")}
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setConfirmOpen(true);
              }}
              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-red-600 hover:bg-red-50"
            >
              <LogOut className="h-4 w-4" />
              {t("Log out")}
            </button>
          </div>
        </div>
      )}

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        size="sm"
        title={t("Log out?")}
        description={t("You will need to sign in again to use the admin.")}
        footer={
          <form action={signOut} className="flex w-full justify-end gap-2">
            <CancelButton onClick={() => setConfirmOpen(false)} />
            <ConfirmButton />
          </form>
        }
      />
    </div>
  );
}

function CancelButton({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  const t = useT();
  return (
    <Button type="button" variant="secondary" onClick={onClick} disabled={pending}>
      {t("Cancel")}
    </Button>
  );
}

function ConfirmButton() {
  const { pending } = useFormStatus();
  const t = useT();
  return (
    <Button type="submit" variant="danger" loading={pending}>
      {!pending && <LogOut className="h-4 w-4" />}
      {t(pending ? "Logging out…" : "Log out")}
    </Button>
  );
}
