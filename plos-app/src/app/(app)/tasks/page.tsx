import { TasksPage } from "@/features/tasks/TasksPage";
import { queryKeys } from "@/lib/query";
import { TASK_VIEWS, type TaskView } from "@/lib/tasks";
import { tasksQuerySchema } from "@/lib/validations/task";
import { getPageSession } from "@/server/auth/require";
import { listPillars } from "@/server/pillars/service";
import { Prefetched } from "@/server/prefetch";
import { listTasks } from "@/server/tasks/service";

export const metadata = { title: "Tasks · PLOS" };

export default async function Tasks({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  const current: TaskView = TASK_VIEWS.includes(view as TaskView) ? (view as TaskView) : "TODAY";
  const session = await getPageSession();
  if (!session) return <TasksPage view={current} />;
  const userId = session.user.id;
  // The first page of this view and the pillar options, as `GET /api/tasks?view=` and
  // `GET /api/pillars` return them (ARCHITECTURE §3.2).
  return (
    <Prefetched
      queries={[
        {
          key: queryKeys.taskList(current),
          infinite: true,
          load: () => listTasks(userId, tasksQuerySchema.parse({ view: current })),
        },
        { key: queryKeys.pillars(), load: () => listPillars(userId) },
      ]}
    >
      <TasksPage view={current} />
    </Prefetched>
  );
}
