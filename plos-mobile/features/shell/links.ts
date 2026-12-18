import type { Href } from "expo-router";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { isSettingsSection } from "~/features/settings/sections";
import { build } from "~/lib/build";
import { DESTINATION_GROUPS, SETTINGS } from "./nav";

/**
 * Opens a link the server sent (a nudge, a ranked item): inside the app when
 * it has that screen, otherwise on the PLOS website in the browser.
 */
/** Destinations whose items have their own screen at `<route>/<id>`. */
const DETAIL_ROUTES = new Set(["/projects", "/relations", "/businesses", "/reviews"]);

export function appRouteFor(linkUrl: string): Href | null {
  const path = linkUrl.split(/[?#]/)[0] ?? "";
  // Pillar pages open from the Board and aren't in More, so they're matched here.
  if (/^\/pillars\/[a-z-]+$/.test(path)) return path as Href;
  // Screens outside More's list, at the web's paths: the Board, Plan your day (the
  // morning brief opens it), About me and setup.
  if (["/board", "/today", "/profile", "/onboarding"].includes(path)) return path as Href;
  const setting = /^\/settings\/([a-z-]+)$/.exec(path)?.[1];
  if (setting && isSettingsSection(setting)) return `/settings/${setting}`;
  for (const item of [...DESTINATION_GROUPS.flatMap((g) => g.items), SETTINGS]) {
    if (typeof item.route !== "string") continue;
    if (path === item.route) return item.route;
    if (path.startsWith(`${item.route}/`)) {
      const rest = path.slice(item.route.length + 1);
      // `/relations/<id>` opens that person; anything deeper opens the section.
      return DETAIL_ROUTES.has(item.route) && /^[\w-]+$/.test(rest) ? (path as Href) : item.route;
    }
  }
  return null;
}

export function openLink(linkUrl: string): Promise<unknown> {
  const route = appRouteFor(linkUrl);
  if (route) {
    router.push(route);
    return Promise.resolve();
  }
  // "//host/…" would resolve to another site; links from the server are paths on PLOS.
  return Linking.openURL(new URL(linkUrl.replace(/^\/{2,}/, "/"), build.apiUrl).toString());
}
