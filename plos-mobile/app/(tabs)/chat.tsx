import { Card } from "~/components/ui/Card";
import { EmptyState } from "~/components/ui/EmptyState";
import { AppScreen } from "~/features/shell/AppScreen";

/** Chat (DESIGN §8.21). Arrives with Reflect and AI (docs/MOBILE-APP-PLAN.md M5). */
export default function ChatScreen() {
  return (
    <AppScreen title="Chat">
      <Card>
        <EmptyState
          title="Chat comes to the app in a later version."
          explanation="It will need a connection, as on the web."
        />
      </Card>
    </AppScreen>
  );
}
