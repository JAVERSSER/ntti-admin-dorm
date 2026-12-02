import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/components/ui/cn";
import { getT } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { ResidentsSection } from "../residents/section";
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
  const supabase = await createClient();

  // Number shown on each tab: students living here now, and every entry of each list.
  const count = (table: string, activeOnly = false) => {
    const q = supabase.from(table).select("*", { count: "exact", head: true });
    return (activeOnly ? q.eq("is_active", true) : q).then((r) => r.count);
  };
  const [residents, rooms, schools, degrees, majors, grades] = await Promise.all([
    count("dorm_residents", true),
    count("rooms"),
    count("institutions"),
    count("degrees"),
    count("majors"),
    count("grades"),
  ]);
  const counts: Record<string, number | null> = { residents, rooms, schools, degrees, majors, grades };

  return (
    <>
      <PageHeader title={t("Setup")} description={t("Your students, and the lists people choose from on the payment and resident forms.")} />
      <nav aria-label={t("Setup")} className="mb-4 flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_rgb(226_232_240)]">
        {SETUP_TABS.map(({ key, label }) => (
          <Link
            key={key}
            href={`/setup?tab=${key}`}
            scroll={false}
            aria-current={key === tab ? "page" : undefined}
            className={cn(
              "whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium",
              key === tab ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800",
            )}
          >
            {t(label)}
            {counts[key] != null && (
              <span
                className={cn(
                  "ml-1.5 rounded-full px-1.5 py-0.5 text-xs tabular-nums",
                  key === tab ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-500",
                )}
              >
                {counts[key]}
              </span>
            )}
          </Link>
        ))}
      </nav>
      {tab === "residents" && <ResidentsSection />}
      {tab === "rooms" && <RoomsSection />}
      {tab === "schools" && <InstitutionsSection />}
      {tab === "degrees" && <DegreesSection />}
      {tab === "majors" && <MajorsSection />}
      {tab === "grades" && <GradesSection />}
    </>
  );
}
