import { LibraryScreen } from "~/features/library/LibraryScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Library (`/library`, DESIGN §14.9a): the list beside the open item on a tablet. */
export default function Library() {
  return (
    <AppScreen title="Library" detail scroll={false} wide>
      <LibraryScreen />
    </AppScreen>
  );
}
