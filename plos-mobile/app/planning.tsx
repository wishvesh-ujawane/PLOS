import { PlanningScreen } from "~/features/planning/PlanningScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Planning (`/planning`, DESIGN §14.4a). */
export default function Planning() {
  return (
    <AppScreen title="Planning" detail>
      <PlanningScreen />
    </AppScreen>
  );
}
