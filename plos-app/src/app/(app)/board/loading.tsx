import { SkeletonRegion } from "@/components/ui/skeleton";

/**
 * Streams the shell and this skeleton at once while the Board is prepared on the
 * server; the filled-in Board follows in the same response (PRD §9, §14.1).
 */
export default function BoardLoading() {
  return <SkeletonRegion label="Loading your Board" lines={3} />;
}
