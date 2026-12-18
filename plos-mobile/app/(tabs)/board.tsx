import { Card } from "~/components/ui/Card";
import { EmptyState } from "~/components/ui/EmptyState";
import { AppScreen } from "~/features/shell/AppScreen";
import { UpdateNotice } from "~/features/updates/UpdateNotice";

/** Board (DESIGN §14.1). The update notice sits above the first section (§17.5). */
export default function BoardScreen() {
  return (
    <AppScreen title="Board">
      <UpdateNotice />
      {/* The Board's sections arrive with the daily loop (docs/MOBILE-APP-PLAN.md M3). */}
      <Card>
        <EmptyState
          title="The Board comes to the app in the next version."
          explanation="Capture already works here, even offline: tap the plus below."
        />
      </Card>
    </AppScreen>
  );
}
