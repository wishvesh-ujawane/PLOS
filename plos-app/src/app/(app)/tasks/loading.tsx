import { SkeletonRegion } from "@/components/ui/skeleton";

/** Streams the shell at once while the task list is prepared on the server (PRD §14.1). */
export default function TasksLoading() {
  return <SkeletonRegion label="Loading tasks" lines={4} />;
}
