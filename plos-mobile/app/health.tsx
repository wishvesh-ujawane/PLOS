import { HealthScreen } from "~/features/health/HealthScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Health (`/health`). */
export default function Health() {
  return (
    <AppScreen title="Health" detail>
      <HealthScreen />
    </AppScreen>
  );
}
