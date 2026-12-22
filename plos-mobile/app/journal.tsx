import { JournalScreen } from "~/features/journal/JournalScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Journal (`/journal`, DESIGN §14.4). */
export default function Journal() {
  return (
    <AppScreen title="Journal" detail>
      <JournalScreen />
    </AppScreen>
  );
}
