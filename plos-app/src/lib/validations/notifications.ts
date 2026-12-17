import { z } from "zod";
import {
  CHANNELS,
  NOTIFICATION_TYPES,
  isScheduledType,
  type NotificationType,
} from "@/lib/notifications";

/** Notifications and push (API §7.17). */
export const prefSchema = z
  .object({
    type: z.enum(NOTIFICATION_TYPES),
    channel: z.enum(CHANNELS),
    enabled: z.boolean(),
    timeMin: z.number().int().min(0).max(1439).nullable().optional(),
  })
  .strict();

/** The whole set: every type on both channels, each scheduled type with one time. */
export const prefsPutSchema = z
  .object({ prefs: z.array(prefSchema).length(NOTIFICATION_TYPES.length * CHANNELS.length) })
  .strict()
  .superRefine((body, ctx) => {
    const seen = new Set<string>();
    const times = new Map<NotificationType, number | null>();
    body.prefs.forEach((p, i) => {
      const key = `${p.type}:${p.channel}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          message: "Each type and channel once.",
          path: ["prefs", i],
        });
      }
      seen.add(key);
      const time = p.timeMin ?? null;
      if (isScheduledType(p.type) && time === null) {
        ctx.addIssue({ code: "custom", message: "Choose a time.", path: ["prefs", i, "timeMin"] });
      }
      if (!isScheduledType(p.type) && time !== null) {
        ctx.addIssue({
          code: "custom",
          message: "This one follows its own schedule.",
          path: ["prefs", i, "timeMin"],
        });
      }
      if (times.has(p.type) && times.get(p.type) !== time) {
        ctx.addIssue({
          code: "custom",
          message: "Use one time for both channels.",
          path: ["prefs", i, "timeMin"],
        });
      }
      times.set(p.type, time);
    });
  });
export type PrefsPutInput = z.infer<typeof prefsPutSchema>;

const deviceLabel = z.string().trim().min(1).max(80);

const webPushSubscriptionSchema = z
  .object({
    kind: z.literal("WEB_PUSH"),
    endpoint: z.string().url().max(2000).startsWith("https://"),
    keys: z
      .object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) })
      .strict(),
    deviceLabel,
  })
  .strict();

/** The Android app (API §7.17): its FCM registration token, no Web Push keys. */
const fcmSubscriptionSchema = z
  .object({
    kind: z.literal("FCM"),
    token: z
      .string()
      .min(32)
      .max(4096)
      .regex(/^[\w:.-]+$/, "This isn't a device token."),
    deviceLabel,
  })
  .strict();

/** A browser's body has no `kind` (API §7.17), so a missing one means Web Push. */
export const subscriptionSchema = z.preprocess(
  (body) =>
    body !== null && typeof body === "object" && !Array.isArray(body) && !("kind" in body)
      ? { ...body, kind: "WEB_PUSH" }
      : body,
  z.discriminatedUnion("kind", [webPushSubscriptionSchema, fcmSubscriptionSchema]),
);
export type SubscriptionInput = z.infer<typeof subscriptionSchema>;

export const testSchema = z
  .object({ channel: z.enum(CHANNELS), subscriptionId: z.string().min(1).optional() })
  .strict();
export type TestInput = z.infer<typeof testSchema>;

export const idParamsSchema = z.object({ id: z.string().min(1) });
