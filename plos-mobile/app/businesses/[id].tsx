import { useLocalSearchParams } from "expo-router";
import { BusinessScreen } from "~/features/businesses/BusinessesScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** A business (`/businesses/[id]`). */
export default function Business() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AppScreen title="Business" detail>
      <BusinessScreen id={id} />
    </AppScreen>
  );
}
