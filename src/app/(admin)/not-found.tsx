import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { getT } from "@/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <p className="text-sm font-semibold text-blue-600">404</p>
      <h2 className="mt-2 text-lg font-semibold text-slate-900">{t("Record not found")}</h2>
      <p className="mt-2 text-sm text-slate-500">{t("It may have been removed, or the link is incorrect.")}</p>
      <Link href="/payments" className={buttonClasses("secondary", "md", "mt-6")}>{t("Back to payments")}</Link>
    </div>
  );
}
