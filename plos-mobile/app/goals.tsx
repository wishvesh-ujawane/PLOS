import { GoalsScreen } from "~/features/goals/GoalsScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Goals (`/goals`, DESIGN §14.3). */
export default function Goals() {
  return (
    <AppScreen title="Goals" detail>
      <GoalsScreen />
    </AppScreen>
  );
}
