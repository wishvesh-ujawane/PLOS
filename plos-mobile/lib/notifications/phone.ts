import { contentFor } from "@/lib/notifications";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Linking, Platform } from "react-native";
import { z } from "zod";
import { ApiError, type ApiClient } from "~/lib/api/client";
import type { KeyValue } from "~/lib/store/database";
import { planReminders, reminderChanges } from "./plan";
import { readReminderInputs } from "./sources";

/**
 * The phone's notifications (ARCHITECTURE §19.6, DESIGN §17.4): reminders set
 * on the phone from the synced data, and this phone as a push device (FCM) for
 * what only the server sends.
 */
const REMINDERS = "reminders";
const MEDICINE = "medicine";
/** The push device this phone registered, so it can be removed later. */
const DEVICE_KEY = "pushDeviceId";

export type Permission = "granted" | "denied" | "undetermined";

let ready: Promise<void> | null = null;

/** Shows reminders while the app is open too, and creates Android's channels once. */
export function setUpNotifications(): Promise<void> {
  ready ??= (async () => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    await Notifications.setNotificationChannelAsync(REMINDERS, {
      name: "Reminders",
      importance: AndroidImportance.DEFAULT,
    });
    // Doses are time-sensitive (FR-NOT-04), so they may sound and peek over other apps.
    await Notifications.setNotificationChannelAsync(MEDICINE, {
      name: "Medicine reminders",
      importance: AndroidImportance.HIGH,
    });
  })();
  return ready;
}

export async function permission(): Promise<Permission> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === "granted" ? "granted" : status === "denied" ? "denied" : "undetermined";
}

/** Android's own dialog (DESIGN §17.4); asked only after a type is turned on. */
export async function askPermission(): Promise<Permission> {
  await setUpNotifications();
  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted" ? "granted" : "denied";
}

export function openAndroidSettings(): Promise<void> {
  return Linking.openSettings();
}

/** When a held reminder was set for (expo-notifications returns the date trigger's time as `value`). */
const dateTrigger = z.object({ value: z.number() });

/**
 * Brings the phone's reminders in line with the plan for the next days, leaving
 * alone the ones that are already right. Without permission there are none. Throws when the inputs can't be read (offline):
 * the reminders already set stay, as they were planned days ahead.
 */
export async function rebuildReminders(api: ApiClient, now = new Date()): Promise<number> {
  if ((await permission()) !== "granted") {
    await Notifications.cancelAllScheduledNotificationsAsync();
    return 0;
  }
  await setUpNotifications();
  const plan = planReminders(await readReminderInputs(api, now));
  const held = (await Notifications.getAllScheduledNotificationsAsync()).map((request) => {
    const trigger = dateTrigger.safeParse(request.trigger);
    return { key: request.identifier, at: trigger.success ? new Date(trigger.data.value) : null };
  });
  const { cancel, set } = reminderChanges(plan, held, now);
  for (const key of cancel) await Notifications.cancelScheduledNotificationAsync(key);
  for (const r of set) {
    const content = contentFor(r.type);
    await Notifications.scheduleNotificationAsync({
      identifier: r.key,
      // Fixed, neutral wording (FR-NOT-03): nothing personal shows on the lock screen.
      content: { title: content.title, body: content.body, data: { url: content.path } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: r.at,
        channelId: r.type === "MEDICATION" ? MEDICINE : REMINDERS,
      },
    });
  }
  return plan.length;
}

const deviceLabel = () =>
  `Android app · ${Platform.OS === "android" ? Platform.constants.Model : "phone"}`;

/**
 * Keeps this phone's push device in step with Android's permission: registered
 * (FCM token, `kind = FCM`) while allowed, removed once it's withdrawn. A build
 * without Firebase has no token; reminders on the phone work without it.
 */
export async function syncPushDevice(api: ApiClient, meta: KeyValue): Promise<"on" | "off"> {
  if ((await permission()) !== "granted") {
    await forgetPushDevice(api, meta);
    return "off";
  }
  let token: string;
  try {
    token = (await Notifications.getDevicePushTokenAsync()).data as string;
  } catch {
    return "off";
  }
  const { data } = await api.request("/api/push/subscriptions", {
    method: "POST",
    body: { kind: "FCM", token, deviceLabel: deviceLabel() },
    schema: z.object({ id: z.string() }),
  });
  await meta.set(DEVICE_KEY, data.id);
  return "on";
}

/** Removes this phone as a push device (permission withdrawn, or signing out). */
export async function forgetPushDevice(api: ApiClient, meta: KeyValue): Promise<void> {
  const id = await meta.get(DEVICE_KEY);
  if (!id) return;
  try {
    await api.request(`/api/push/subscriptions/${id}`, { method: "DELETE", schema: z.unknown() });
  } catch (error) {
    // Already removed (on the web, or the token expired): nothing left to do.
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  }
  await meta.remove(DEVICE_KEY);
}

export async function pushDeviceId(meta: KeyValue): Promise<string | null> {
  return meta.get(DEVICE_KEY);
}

/** Erases the phone's reminders (signing out). */
export function cancelReminders(): Promise<void> {
  return Notifications.cancelAllScheduledNotificationsAsync();
}

/** The path a tapped notification opens, from the reminder or the server's FCM message. */
export function pathOf(response: Notifications.NotificationResponse): string | null {
  const url: unknown = response.notification.request.content.data?.url;
  // A path inside the app only: "//host" would leave it.
  return typeof url === "string" && /^\/(?!\/)/.test(url) ? url : null;
}

export { addPushTokenListener, useLastNotificationResponse } from "expo-notifications";
