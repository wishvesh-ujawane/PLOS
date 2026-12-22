import { useLocalSearchParams } from "expo-router";
import { ProjectDetailScreen } from "~/features/projects/ProjectsScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** A project (`/projects/[id]`). */
export default function Project() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AppScreen title="Project" detail>
      <ProjectDetailScreen id={id} />
    </AppScreen>
  );
}
