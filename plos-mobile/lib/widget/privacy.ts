import { LOCK_KEY } from "~/lib/auth/lock";
import type { KeyValue } from "~/lib/store/database";

/**
 * Whether the home-screen widget may show titles (owner decision 22 Dec 2026).
 * The owner's own choice wins; until one is made, titles are hidden while app
 * lock is on, because anyone near the phone can read the widget.
 */
export const WIDGET_TITLES_KEY = "widgetTitles";

export async function showsTitles(meta: Pick<KeyValue, "get">): Promise<boolean> {
  const choice = await meta.get(WIDGET_TITLES_KEY);
  if (choice === "show") return true;
  if (choice === "hide") return false;
  return (await meta.get(LOCK_KEY)) !== "on";
}
