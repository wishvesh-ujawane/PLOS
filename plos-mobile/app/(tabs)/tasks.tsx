import { TasksScreen } from "~/features/tasks/TasksScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Tasks (`/tasks`, DESIGN §14.3): the Today tab, as on the web. */
export default function Tasks() {
  return (
    <AppScreen title="Tasks" scroll={false} wide>
      <TasksScreen />
    </AppScreen>
  );
}
