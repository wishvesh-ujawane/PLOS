import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AccessibilityInfo } from "react-native";
import { useToast } from "~/components/ui/Toast";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";

/**
 * Pull to refresh (DESIGN §17.2): sends what's waiting, then reads again what's
 * on screen. Offline it says so instead of pretending. "Sync now" in Settings
 * does the same for anyone who can't make the gesture.
 */
export function useRefresh(): { refreshing: boolean; refresh: () => Promise<void> } {
  const { online } = useSyncStatus();
  const { syncNow } = useSyncActions();
  const client = useQueryClient();
  const toast = useToast();
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    if (!online) {
      toast("You're offline. This is what was saved.");
      return;
    }
    setRefreshing(true);
    try {
      await syncNow();
      const failed = client
        .getQueryCache()
        .findAll({ type: "active" })
        .some((query) => query.state.status === "error");
      if (failed) toast("Couldn't refresh everything. Try again.");
      else AccessibilityInfo.announceForAccessibility("Refreshed");
    } catch {
      toast("Couldn't refresh. This is what was saved.");
    } finally {
      setRefreshing(false);
    }
  }
  return { refreshing, refresh };
}
