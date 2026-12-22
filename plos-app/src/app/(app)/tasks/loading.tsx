import { SplitPanes } from "@/components/layout/SplitView";
import { SkeletonRegion } from "@/components/ui/skeleton";

/**
 * Streams the shell at once while the task list is prepared on the server (PRD §14.1),
 * already in the page's two panes, so nothing moves when it arrives.
 */
export default function TasksLoading() {
  return (
    <SplitPanes
      listLabel="Task list"
      list={<SkeletonRegion label="Loading tasks" lines={4} />}
      detailProps={{ "aria-hidden": true, className: "tablet:bg-surface" }}
    >
      {null}
    </SplitPanes>
  );
}
