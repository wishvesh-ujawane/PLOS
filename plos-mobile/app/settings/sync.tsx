import { router } from "expo-router";
import { Card } from "~/components/ui/Card";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Notice } from "~/components/ui/Notice";
import { AppScreen } from "~/features/shell/AppScreen";
import { syncSummary } from "~/features/sync/summary";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";

/**
 * Settings → This phone → Sync (DESIGN §17.2): when it last synced, what's
 * waiting, **Sync now**, and the way to Sync issues.
 */
export default function SyncScreen() {
  const sync = useSyncStatus();
  const { syncNow } = useSyncActions();
  return (
    <AppScreen title="Sync" detail>
      <Card>
        <AppText tone="inkMuted" accessibilityLiveRegion="polite">
          {syncSummary(sync)}
        </AppText>
        {sync.issues > 0 ? (
          <Notice
            tone="attention"
            action={
              <Button
                label="Review"
                variant="ghost"
                onPress={() => router.push("/settings/sync-issues")}
              />
            }
          >
            {`${sync.issues} ${sync.issues === 1 ? "change needs" : "changes need"} your attention.`}
          </Notice>
        ) : null}
        <Button
          label="Sync now"
          loading={sync.sending}
          disabled={!sync.online}
          accessibilityHint={sync.online ? undefined : "Needs a connection"}
          onPress={() => void syncNow()}
        />
        <Button
          label="Sync issues"
          variant="ghost"
          onPress={() => router.push("/settings/sync-issues")}
        />
      </Card>
    </AppScreen>
  );
}
