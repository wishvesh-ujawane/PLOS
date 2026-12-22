import { OnboardingScreen } from "~/features/onboarding/OnboardingScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Setup (`/onboarding`, the web's path), offered on the Board until it's finished. */
export default function Onboarding() {
  return (
    <AppScreen title="Set up PLOS" detail>
      <OnboardingScreen />
    </AppScreen>
  );
}
