import { SkeletonRegion } from "@/components/ui/skeleton";

/** Streams the shell at once while the day plan is prepared on the server (PRD §14.1). */
export default function PlanningLoading() {
  return <SkeletonRegion label="Loading your day" lines={4} />;
}
