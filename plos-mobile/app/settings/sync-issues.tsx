import { AppScreen } from "~/features/shell/AppScreen";
import { SyncIssues } from "~/features/sync/SyncIssues";

/** Settings → This phone → Sync → Sync issues (DESIGN §17.2). */
export default function SyncIssuesScreen() {
  return (
    <AppScreen title="Sync issues" detail>
      <SyncIssues />
    </AppScreen>
  );
}
