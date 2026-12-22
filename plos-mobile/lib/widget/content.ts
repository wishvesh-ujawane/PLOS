import { formatDay, formatMinutes, formatTime, todayIst } from "@/lib/dates";
import { nowAndNext } from "@/lib/planning";
// Relative on purpose: when the Android build records the widget's first layout,
// expo-widgets follows only relative imports and empties every other one, and
// these values are read as soon as this file loads.
import { space } from "../theme/space";
import { colors, radius, text } from "../theme/tokens";

/**
 * The home-screen widget's content (PRD FR-MOB-12, DESIGN §17.8): today's One
 * Thing, then the block now and the next one. Only block titles and times, no
 * amounts, health values or names (FR-NOT-03 applies outside the app). Android
 * redraws it only when the app or its background task runs, so it states each
 * block's times and when it was updated, never "now". Pure.
 */
interface Palette {
  surface: string;
  ink: string;
  inkMuted: string;
}

export interface TodayWidgetProps {
  /** "ONE THING", or empty when signed out. */
  eyebrow: string;
  title: string;
  now: string;
  next: string;
  /** "Updated 22 Dec, 9:40 AM", or empty when signed out. */
  updated: string;
  /** Both themes: the widget follows the phone's, which only the widget knows. */
  palette: { light: Palette; dark: Palette };
  /** Design tokens in dp: the widget's layout can't import them itself. */
  sizes: typeof WIDGET_SIZES;
}

export interface WidgetSource {
  oneThing: string | null;
  blocks: readonly {
    title: string;
    startMin: number;
    endMin: number;
    done: boolean;
    containerId: string | null;
  }[];
}

const pick = (p: Palette): Palette => ({
  surface: p.surface,
  ink: p.ink,
  inkMuted: p.inkMuted,
});
export const WIDGET_PALETTE = { light: pick(colors.light), dark: pick(colors.dark) };
export const WIDGET_SIZES = {
  radius: radius.lg,
  padding: space[4],
  gap: space[1],
  eyebrow: text.eyebrow.fontSize,
  title: text.subheading.fontSize,
  line: text.small.fontSize,
};

export function todayWidget(
  source: WidgetSource,
  nowMin: number,
  at: Date,
  options: { titles: boolean } = { titles: true },
): TodayWidgetProps {
  const base = {
    updated: `Updated ${formatDay(todayIst(at))}, ${formatTime(at)}`,
    palette: WIDGET_PALETTE,
    sizes: WIDGET_SIZES,
  };
  if (!options.titles) {
    return { ...base, eyebrow: "TODAY", title: "Open PLOS to see your plan", now: "", next: "" };
  }
  const { now, next } = nowAndNext(source.blocks, nowMin);
  return {
    ...base,
    eyebrow: "ONE THING",
    title: source.oneThing?.trim() || "Plan your day",
    now: now ? `${formatMinutes(now.startMin)}–${formatMinutes(now.endMin)} · ${now.title}` : "",
    next: next ? `Then ${formatMinutes(next.startMin)} · ${next.title}` : "",
  };
}

/** Signed out: nothing of the account stays on the home screen. */
export const SIGNED_OUT_WIDGET: TodayWidgetProps = {
  eyebrow: "",
  title: "Open PLOS to sign in",
  now: "",
  next: "",
  updated: "",
  palette: WIDGET_PALETTE,
  sizes: WIDGET_SIZES,
};
