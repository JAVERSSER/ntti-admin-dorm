import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/components/ui/cn";
import { getT } from "@/i18n/server";
import { RoomsSection } from "../rooms/section";
import { InstitutionsSection } from "../institutions/section";
import { DegreesSection } from "../degrees/section";
import { MajorsSection } from "../majors/section";
import { GradesSection } from "../grades/section";
import { SETUP_TABS, toSetupTab } from "./tabs";

export default async function SetupPage({ searchParams }: PageProps<"/setup">) {
  const sp = await searchParams;
  const tab = toSetupTab(sp.tab);
  const t = await getT();

  return (
    <>
      <PageHeader title={t("Setup")} description={t("The lists people choose from on the payment and resident forms.")} />
      <nav aria-label={t("Setup")} className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {SETUP_TABS.map(({ key, label }) => (
          <Link
            key={key}
            href={`/setup?tab=${key}`}
            scroll={false}
            aria-current={key === tab ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium",
              key === tab ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800",
            )}
          >
            {t(label)}
          </Link>
        ))}
      </nav>
      {tab === "rooms" && <RoomsSection />}
      {tab === "schools" && <InstitutionsSection sp={sp} />}
      {tab === "degrees" && <DegreesSection />}
      {tab === "majors" && <MajorsSection />}
      {tab === "grades" && <GradesSection />}
    </>
  );
}
