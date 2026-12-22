import { ProjectsScreen } from "~/features/projects/ProjectsScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Projects (`/projects`, DESIGN §14.3). */
export default function Projects() {
  return (
    <AppScreen title="Projects" detail>
      <ProjectsScreen />
    </AppScreen>
  );
}
