import { useCallback, useEffect, useRef } from "react";
import { openLink } from "~/features/shell/links";
import {
  addPushTokenListener,
  pathOf,
  rebuildReminders,
  setUpNotifications,
  syncPushDevice,
  useLastNotificationResponse,
} from "~/lib/notifications/phone";
import { useApi, useSyncMeta, useSyncStatus } from "~/lib/sync/provider";

/** Rebuilds come after syncs, which can follow each other quickly; one a minute is enough. */
const AT_MOST_EVERY_MS = 60_000;
/** Notifications already opened, so a remount doesn't open one again. */
const opened = new Set<string>();

/** Rebuilds the reminders and this phone's push device now, e.g. after Settings saved. */
export function useRefreshPhoneNotifications(): () => Promise<void> {
  const api = useApi();
  const meta = useSyncMeta();
  return useCallback(async () => {
    await Promise.all([rebuildReminders(api), syncPushDevice(api, meta)]);
  }, [api, meta]);
}

/**
 * Keeps the phone's notifications current (ARCHITECTURE §19.6): the reminders
 * are rebuilt after syncs while online, the push device follows token changes,
 * and a tapped notification opens its screen. Renders nothing.
 */
export function PhoneNotifications() {
  const { online, lastSyncedAt } = useSyncStatus();
  const refresh = useRefreshPhoneNotifications();
  const lastRun = useRef(0);

  useEffect(() => {
    void setUpNotifications();
  }, []);

  useEffect(() => {
    if (!online) return;
    const wait = lastRun.current + AT_MOST_EVERY_MS - Date.now();
    const run = () => {
      lastRun.current = Date.now();
      // Offline or the server not answering: the reminders set earlier stay (planned days ahead).
      refresh().catch(() => undefined);
    };
    if (wait <= 0) {
      run();
      return;
    }
    // A sync inside the minute still counts: it runs once the minute is up.
    const timer = setTimeout(run, wait);
    return () => clearTimeout(timer);
  }, [online, lastSyncedAt, refresh]);

  useEffect(() => {
    const subscription = addPushTokenListener(() => {
      refresh().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [refresh]);

  const response = useLastNotificationResponse();
  useEffect(() => {
    if (!response) return;
    const id = `${response.notification.request.identifier}@${response.notification.date}`;
    if (opened.has(id)) return;
    opened.add(id);
    const path = pathOf(response);
    if (!path) return;
    try {
      void openLink(path);
    } catch {
      // No screens to open (the "Update required" screen is showing): the app stays where it is.
    }
  }, [response]);

  return null;
}
