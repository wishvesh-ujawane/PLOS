import {
  CHANNELS,
  isScheduledType,
  NOTIFICATION_INFO,
  NOTIFICATION_TYPES,
  type NotificationType,
} from "@/lib/notifications";
import { parseTime, timeText } from "~/features/shell/time";
import type { Pref } from "./schemas";

/**
 * The notification settings as a form (DESIGN §14.13): a switch per type and channel,
 * and one time per timed type, as typed ("7:" on the way to "7:30"). Pure.
 */
export type SwitchKey = `${NotificationType}:${Pref["channel"]}`;
export type TimeKey = `${NotificationType}:TIME`;
export type PrefsForm = Record<SwitchKey, boolean> & Record<TimeKey, string>;

export function formFromPrefs(prefs: readonly Pref[]): PrefsForm {
  const find = (type: NotificationType, channel: Pref["channel"]) =>
    prefs.find((p) => p.type === type && p.channel === channel);
  const entries = NOTIFICATION_TYPES.flatMap((type) => [
    ...CHANNELS.map((channel) => [`${type}:${channel}`, find(type, channel)?.enabled ?? false]),
    [
      `${type}:TIME`,
      timeText(
        find(type, "PUSH")?.timeMin ??
          find(type, "EMAIL")?.timeMin ??
          NOTIFICATION_INFO[type].defaultTimeMin,
      ),
    ],
  ]);
  // Every type has all its keys, built right above.
  return Object.fromEntries(entries) as PrefsForm;
}

/**
 * The full list the API takes: the saved settings with the form over them. `stored` is
 * the form as it will come back. Or the first time that isn't one.
 */
export function prefsFromForm(
  form: PrefsForm,
  prefs: readonly Pref[],
): { ok: true; prefs: Pref[]; stored: PrefsForm } | { ok: false; error: string } {
  const next: Pref[] = [];
  for (const pref of prefs) {
    const enabled = form[`${pref.type}:${pref.channel}`];
    if (!isScheduledType(pref.type)) {
      next.push({ ...pref, enabled });
      continue;
    }
    const timeMin = parseTime(form[`${pref.type}:TIME`]);
    if (timeMin === null || Number.isNaN(timeMin)) {
      return {
        ok: false,
        error: `Use a time like 6:30 for ${NOTIFICATION_INFO[pref.type].label}.`,
      };
    }
    next.push({ ...pref, enabled, timeMin });
  }
  return { ok: true, prefs: next, stored: formFromPrefs(next) };
}
