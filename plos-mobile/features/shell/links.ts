import type { Href } from "expo-router";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { build } from "~/lib/build";
import { DESTINATION_GROUPS, SETTINGS } from "./nav";

/**
 * Opens a link the server sent (a nudge, a ranked item): inside the app when
 * it has that screen, otherwise on the PLOS website in the browser.
 */
export function appRouteFor(linkUrl: string): Href | null {
  const path = linkUrl.split(/[?#]/)[0] ?? "";
  for (const item of [...DESTINATION_GROUPS.flatMap((g) => g.items), SETTINGS]) {
    if (typeof item.route !== "string") continue;
    if (path === item.route || path.startsWith(`${item.route}/`)) return item.route;
  }
  return null;
}

export function openLink(linkUrl: string): Promise<unknown> {
  const route = appRouteFor(linkUrl);
  if (route) {
    router.push(route);
    return Promise.resolve();
  }
  return Linking.openURL(new URL(linkUrl, build.apiUrl).toString());
}
