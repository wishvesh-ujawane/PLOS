import { useLocalSearchParams } from "expo-router";
import { ReviewScreen } from "~/features/reviews/ReviewsScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** A weekly review (`/reviews/[id]`): full screen, no tab bar. */
export default function ReviewRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AppScreen title="Weekly review" detail>
      <ReviewScreen id={id} />
    </AppScreen>
  );
}
