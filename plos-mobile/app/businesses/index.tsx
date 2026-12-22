import { BusinessesScreen } from "~/features/businesses/BusinessesScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Businesses (`/businesses`). */
export default function Businesses() {
  return (
    <AppScreen title="Businesses" detail>
      <BusinessesScreen />
    </AppScreen>
  );
}
