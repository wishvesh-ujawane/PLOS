import { istMinutes, todayIst } from "@/lib/dates";
import { z } from "zod";
import type { ApiClient } from "~/lib/api/client";
import { keyValue } from "~/lib/store/database";
import { appDatabase } from "~/lib/store/open";
import { SIGNED_OUT_WIDGET, todayWidget, type WidgetSource } from "./content";
import { showsTitles } from "./privacy";
import { TodayWidget } from "./TodayWidget";

/**
 * Keeps the home-screen widget current (DESIGN §17.8): from the Board when the
 * app shows it, and from the background task. It shows what was last synced.
 */
const boardSchema = z.object({
  dailyEntry: z.object({ oneThing: z.string().nullable() }).nullable(),
  dayBlocks: z.array(
    z.object({
      title: z.string(),
      startMin: z.number(),
      endMin: z.number(),
      done: z.boolean(),
      containerId: z.string().nullable(),
    }),
  ),
});

/** What the widget last showed and when, so a changed privacy choice applies at once. */
let last: { source: WidgetSource; at: Date } | null = null;
/** Rises on sign-out, so a drawing that was still being prepared is dropped. */
let account = 0;

export async function drawWidget(source: WidgetSource, at = new Date()): Promise<void> {
  const drawnFor = account;
  last = { source, at };
  const titles = await showsTitles(keyValue(await appDatabase(), "meta"));
  if (drawnFor !== account) return;
  try {
    TodayWidget.updateSnapshot(todayWidget(source, istMinutes(at), at, { titles }));
  } catch {
    // No widget support on this phone: there is nothing to show it on.
  }
}

/** From the Board, whenever what it shows changes. */
export function showOnWidget(source: WidgetSource): void {
  // If the saved settings can't be read, the widget keeps what it had.
  void drawWidget(source).catch(() => undefined);
}

/** After "Show titles on the widget" or app lock changed. */
export async function refreshWidgetPrivacy(): Promise<void> {
  if (last) await drawWidget(last.source, last.at);
  // Nothing drawn since the app started: hide until the Board or the background task draws it.
  else if (!(await showsTitles(keyValue(await appDatabase(), "meta"))))
    await drawWidget({ oneThing: null, blocks: [] });
}

export async function refreshWidget(api: ApiClient, now = new Date()): Promise<void> {
  const { data } = await api.request(`/api/board?date=${todayIst(now)}`, { schema: boardSchema });
  await drawWidget({ oneThing: data.dailyEntry?.oneThing ?? null, blocks: data.dayBlocks }, now);
}

/** Signing out: nothing of the account stays on the home screen. */
export function clearWidget(): void {
  account += 1;
  last = null;
  try {
    TodayWidget.updateSnapshot(SIGNED_OUT_WIDGET);
  } catch {
    // As above: no widget to clear.
  }
}
