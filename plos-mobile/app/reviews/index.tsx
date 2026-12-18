import { ReviewsScreen } from "~/features/reviews/ReviewsScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Weekly reviews (`/reviews`, DESIGN §14.6). */
export default function Reviews() {
  return (
    <AppScreen title="Reviews" detail>
      <ReviewsScreen />
    </AppScreen>
  );
}
