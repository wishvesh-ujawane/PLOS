import { ProfileScreen } from "~/features/profile/ProfileScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** About me (`/profile`, the web's path), opened from Settings and Memory. */
export default function Profile() {
  return (
    <AppScreen title="About me" detail>
      <ProfileScreen />
    </AppScreen>
  );
}
