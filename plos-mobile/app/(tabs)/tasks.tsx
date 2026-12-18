import { Card } from "~/components/ui/Card";
import { EmptyState } from "~/components/ui/EmptyState";
import { AppScreen } from "~/features/shell/AppScreen";

/** Today's tasks (DESIGN §14.3). Arrives with the daily loop (docs/MOBILE-APP-PLAN.md M3). */
export default function TasksScreen() {
  return (
    <AppScreen title="Tasks">
      <Card>
        <EmptyState
          title="Tasks come to the app in the next version."
          explanation="Anything you capture now waits in the Inbox."
        />
      </Card>
    </AppScreen>
  );
}
