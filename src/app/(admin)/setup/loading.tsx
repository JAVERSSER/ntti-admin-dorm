import { Suspense } from "react";
import { SkeletonPage } from "@/components/ui/skeleton";
import { SetupSkeleton, SetupSkeletonFromUrl } from "./setup-skeleton";

// Same layout as the Setup page: header, the six tabs, then the open tab's buttons and list
// (Residents by default). The tab comes from ?tab= in the URL.
export default function Loading() {
  return (
    <SkeletonPage>
      <Suspense fallback={<SetupSkeleton tab="residents" />}>
        <SetupSkeletonFromUrl />
      </Suspense>
    </SkeletonPage>
  );
}
