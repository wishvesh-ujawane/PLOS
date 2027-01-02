import { SearchScreen } from "~/features/search/SearchScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Search (`/search`, DESIGN §17.12), opened from the Board's app bar and More. */
export default function Search() {
  return (
    <AppScreen title="Search" detail>
      <SearchScreen />
    </AppScreen>
  );
}
