import { weekStart, todayIst, istMinutes } from "@/lib/dates";
import { NOTIFICATION_TYPES, CHANNELS } from "@/lib/notifications";
import { z } from "zod";
import type { ApiClient } from "~/lib/api/client";
import { PHONE_TYPES, type PhoneType, type ReminderInputs } from "./plan";

/**
 * What the phone's reminders are planned from (ARCHITECTURE §19.6), read
 * fresh from the API. Only the fields the rules need are checked, so a screen's
 * richer schema can change without touching this. Throws when offline or the
 * server can't answer: the reminders already set stay until the next rebuild.
 */
const prefsSchema = z.array(
  z.object({
    type: z.enum(NOTIFICATION_TYPES),
    channel: z.enum(CHANNELS),
    enabled: z.boolean(),
    timeMin: z.number().nullable(),
  }),
);
const meSchema = z.object({
  user: z.object({ quietStartMin: z.number(), quietEndMin: z.number() }),
});
const checkInSchema = z.object({ logged: z.boolean() });
const reviewsSchema = z.array(z.object({ weekStart: z.string(), status: z.string() }));
const checkupsSchema = z.array(z.object({ nextDueOn: z.string().nullable() }));
const keyDatesSchema = z.array(
  z.object({ nextOccurrence: z.string().nullable(), leadDays: z.array(z.number()) }),
);
const medicationsSchema = z.array(
  z.object({
    id: z.string(),
    timesMin: z.array(z.number()),
    daysOfWeek: z.array(z.number()),
    startDate: z.string(),
    endDate: z.string().nullable(),
    active: z.boolean(),
  }),
);
const dosesSchema = z.array(
  z.object({ medicationId: z.string(), scheduledFor: z.string(), status: z.string().nullable() }),
);

const isPhoneType = (type: string): type is PhoneType =>
  (PHONE_TYPES as readonly string[]).includes(type);

export async function readReminderInputs(api: ApiClient, now: Date): Promise<ReminderInputs> {
  const today = todayIst(now);
  const get = async <T>(path: string, schema: z.ZodType<T>) =>
    (await api.request(path, { schema })).data;
  const [prefs, me, checkIn, reviews, checkups, keyDates, medications, doses] = await Promise.all([
    get("/api/notifications/prefs", prefsSchema),
    get("/api/me", meSchema),
    get(`/api/health/check-in/${today}`, checkInSchema),
    get("/api/reviews?limit=1", reviewsSchema),
    get("/api/checkups", checkupsSchema),
    // Every date: lead days reach up to 60 days ahead (DATABASE "key_dates"), past /upcoming's range.
    get("/api/key-dates", keyDatesSchema),
    get("/api/medications", medicationsSchema),
    get(`/api/medications/doses?date=${today}`, dosesSchema),
  ]);

  const push: ReminderInputs["push"] = {};
  for (const p of prefs)
    if (p.channel === "PUSH" && isPhoneType(p.type))
      push[p.type] = { enabled: p.enabled, timeMin: p.timeMin };

  const latest = reviews[0];
  return {
    now,
    quiet: { startMin: me.user.quietStartMin, endMin: me.user.quietEndMin },
    push,
    checkedInToday: checkIn.logged,
    reviewFinalThisWeek: latest?.weekStart === weekStart(today) && latest.status === "FINAL",
    checkupsDueOn: checkups.flatMap((c) => (c.nextDueOn ? [c.nextDueOn] : [])),
    keyDates: keyDates.flatMap((k) =>
      k.nextOccurrence ? [{ nextOccurrence: k.nextOccurrence, leadDays: k.leadDays }] : [],
    ),
    medications,
    recordedToday: new Set(
      doses
        .filter((d) => d.status !== null)
        .map((d) => `${d.medicationId}@${istMinutes(new Date(d.scheduledFor))}`),
    ),
  };
}
