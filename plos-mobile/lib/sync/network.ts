import type { NetworkState } from "expo-network";

/** Whether to try sending. `isInternetReachable` is unknown for a moment after a change; connected is enough then. */
export function isOnline(state: NetworkState): boolean {
  return Boolean(state.isConnected) && state.isInternetReachable !== false;
}
