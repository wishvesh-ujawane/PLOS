import { LearningScreen } from "~/features/learning/LearningScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Learning (`/learning`, DESIGN §14.9). */
export default function Learning() {
  return (
    <AppScreen title="Learning" detail>
      <LearningScreen />
    </AppScreen>
  );
}
