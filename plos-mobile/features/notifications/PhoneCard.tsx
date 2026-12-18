import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Notice } from "~/components/ui/Notice";
import {
  askPermission,
  openAndroidSettings,
  permission,
  type Permission,
} from "~/lib/notifications/phone";
import { useRefreshPhoneNotifications } from "./PhoneNotifications";

/** Android's notification permission, read again when the owner comes back from its settings. */
function usePermission(): [Permission | null, (next: Permission) => void] {
  const [state, setState] = useState<Permission | null>(null);
  const read = useCallback(() => {
    permission().then(setState, () => setState("undetermined"));
  }, []);
  useEffect(() => {
    read();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") read();
    });
    return () => sub.remove();
  }, [read]);
  return [state, setState];
}

/**
 * This phone in Settings → Notifications (DESIGN §17.4). Permission is asked
 * only once a type is on for push, first with this notice, then Android's dialog.
 */
export function PhoneCard({ pushOn }: { pushOn: boolean }) {
  const [state, setState] = usePermission();
  const refresh = useRefreshPhoneNotifications();
  const [asking, setAsking] = useState(false);

  if (state === null) return null;
  if (state === "denied")
    return (
      <Notice
        tone="attention"
        action={
          <Button
            label="Open Android settings"
            variant="ghost"
            onPress={() => void openAndroidSettings()}
          />
        }
      >
        Notifications are blocked on this phone. Reminders will go to your email.
      </Notice>
    );
  if (state === "undetermined")
    return pushOn ? (
      <Notice
        action={
          <Button
            label="Allow"
            variant="secondary"
            loading={asking}
            onPress={() => {
              setAsking(true);
              askPermission()
                .then((next) => {
                  setState(next);
                  if (next === "granted") return refresh();
                })
                .catch(() => undefined)
                .finally(() => setAsking(false));
            }}
          />
        }
      >
        Allow notifications on this phone to get reminders. You can turn them off anytime.
      </Notice>
    ) : null;
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        This phone
      </AppText>
      <AppText tone="inkMuted">
        Reminders are set on this phone, so they arrive even without a connection. Approvals waiting
        and the test come from the server.
      </AppText>
    </Card>
  );
}
