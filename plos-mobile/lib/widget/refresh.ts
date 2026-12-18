import { istMinutes, todayIst } from "@/lib/dates";
import { z } from "zod";
import type { ApiClient } from "~/lib/api/client";
import { SIGNED_OUT_WIDGET, todayWidget, type WidgetSource } from "./content";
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

export function showOnWidget(source: WidgetSource, now = new Date()): void {
  try {
    TodayWidget.updateSnapshot(todayWidget(source, istMinutes(now)));
  } catch {
    // No widget support on this phone: there is nothing to show it on.
  }
}

export async function refreshWidget(api: ApiClient, now = new Date()): Promise<void> {
  const { data } = await api.request(`/api/board?date=${todayIst(now)}`, { schema: boardSchema });
  showOnWidget({ oneThing: data.dailyEntry?.oneThing ?? null, blocks: data.dayBlocks }, now);
}

/** Signing out: nothing of the account stays on the home screen. */
export function clearWidget(): void {
  try {
    TodayWidget.updateSnapshot(SIGNED_OUT_WIDGET);
  } catch {
    // As above: no widget to clear.
  }
}
