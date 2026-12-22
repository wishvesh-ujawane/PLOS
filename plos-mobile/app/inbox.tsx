import { InboxScreen } from "~/features/inbox/InboxScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Inbox (`/inbox`, DESIGN §14.3). */
export default function Inbox() {
  return (
    <AppScreen title="Inbox" detail>
      <InboxScreen />
    </AppScreen>
  );
}
