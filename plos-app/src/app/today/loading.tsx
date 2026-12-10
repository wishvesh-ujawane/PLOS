import { SkeletonRegion } from "@/components/ui/skeleton";

/** Shows at once while "Plan your day" is prepared on the server (PRD §14.1). */
export default function TodayLoading() {
  return (
    <main className="mx-auto max-w-[720px] px-4 py-10">
      <SkeletonRegion label="Loading your morning brief" lines={4} />
    </main>
  );
}
