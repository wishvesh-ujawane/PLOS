import { HabitsScreen } from "~/features/habits/HabitsScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Habits (`/habits`, DESIGN §14.3). */
export default function Habits() {
  return (
    <AppScreen title="Habits" detail>
      <HabitsScreen />
    </AppScreen>
  );
}
