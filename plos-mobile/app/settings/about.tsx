import { AboutCard } from "~/features/updates/AboutCard";
import { AppScreen } from "~/features/shell/AppScreen";

/** Settings → This phone → About (DESIGN §17.5). */
export default function AboutScreen() {
  return (
    <AppScreen title="About" detail>
      <AboutCard />
    </AppScreen>
  );
}
