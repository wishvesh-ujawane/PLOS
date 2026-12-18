import { PlanYourDay } from "~/features/planning/PlanYourDay";
import { AppScreen } from "~/features/shell/AppScreen";

/** Plan your day (`/today`, DESIGN §14.4b): full screen, no tab bar. */
export default function Today() {
  return (
    <AppScreen title="Plan your day" detail>
      <PlanYourDay />
    </AppScreen>
  );
}
