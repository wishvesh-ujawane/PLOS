import { RelationsScreen } from "~/features/relations/RelationsScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Relations (`/relations`). */
export default function Relations() {
  return (
    <AppScreen title="Relations" detail>
      <RelationsScreen />
    </AppScreen>
  );
}
