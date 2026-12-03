import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { getT } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { ResidentsSection } from "../residents/section";
import { RoomsSection } from "../rooms/section";
import { InstitutionsSection } from "../institutions/section";
import { DegreesSection } from "../degrees/section";
import { MajorsSection } from "../majors/section";
import { GradesSection } from "../grades/section";
import { SETUP_TABS, toSetupTab } from "./tabs";
import { SetupTabBar, type SetupTabCounts } from "./setup-tab-bar";
import { SetupSectionSkeleton } from "./setup-skeleton";

export default async function SetupPage({ searchParams }: PageProps<"/setup">) {
  const sp = await searchParams;
  const tab = toSetupTab(sp.tab);
  const t = await getT();
  const supabase = await createClient();

  // Number shown on each tab: students living here now, and every entry of each list.
  // Not awaited here: the header, tabs and the open tab's skeleton show right away, the numbers fill in after.
  const count = (table: string, activeOnly = false) => {
    const q = supabase.from(table).select("*", { count: "exact", head: true });
    return (activeOnly ? q.eq("is_active", true) : q).then((r) => r.count);
  };
  const counts: Promise<SetupTabCounts> = Promise.all([
    count("dorm_residents", true),
    count("rooms"),
    count("institutions"),
    count("degrees"),
    count("majors"),
    count("grades"),
  ]).then(([residents, rooms, schools, degrees, majors, grades]) => ({ residents, rooms, schools, degrees, majors, grades }));

  return (
    <>
      <PageHeader title={t("Residents & lists")} description={t("Your residents, and the lists people choose from on the payment and resident forms.")} />
      <SetupTabBar
        tab={tab}
        label={t("Residents & lists")}
        tabs={SETUP_TABS.map(({ key, label }) => ({ key, label: t(label) }))}
        counts={counts}
      />
      {/* A new key per tab: switching tabs shows that tab's skeleton at once instead of freezing on the old one. */}
      <Suspense key={tab} fallback={<SetupSectionSkeleton tab={tab} watch />}>
        {tab === "residents" && <ResidentsSection />}
        {tab === "rooms" && <RoomsSection />}
        {tab === "schools" && <InstitutionsSection />}
        {tab === "degrees" && <DegreesSection />}
        {tab === "majors" && <MajorsSection />}
        {tab === "grades" && <GradesSection />}
      </Suspense>
    </>
  );
}
