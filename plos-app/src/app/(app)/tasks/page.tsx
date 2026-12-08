import { TasksPage } from "@/features/tasks/TasksPage";
import { TASK_VIEWS, type TaskView } from "@/lib/tasks";

export const metadata = { title: "Tasks · PLOS" };

export default async function Tasks({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  const current: TaskView = TASK_VIEWS.includes(view as TaskView) ? (view as TaskView) : "TODAY";
  return <TasksPage view={current} />;
}
