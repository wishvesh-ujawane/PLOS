import type { CheckIn, Checkup, Dose, Medication, Trend } from "@/features/health/use-health";
import { z } from "zod";
import type { QueuedChange } from "~/lib/sync/outbox";
import { queueAction } from "~/lib/sync/registry";

/** Health answers (API §7.13), checked on arrival and typed against the web's DTOs. */
const num = z.number().nullable();
export const checkInSchema: z.ZodType<CheckIn> = z.object({
  date: z.string(),
  sleepHours: num,
  steps: num,
  workoutMin: num,
  workoutType: z.string().nullable(),
  weightKg: num,
  waterL: num,
  mood: num,
  energy: num,
  logged: z.boolean(),
});
export const trendSchema: z.ZodType<Trend> = z.object({
  points: z.array(z.object({ date: z.string(), value: z.number() })),
  average: num,
  streak: z.number().optional(),
});
export const medicationListSchema: z.ZodType<Medication[]> = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    dose: z.string(),
    timesMin: z.array(z.number()),
    daysOfWeek: z.array(z.number()),
    startDate: z.string(),
    endDate: z.string().nullable(),
    active: z.boolean(),
    notes: z.string().nullable(),
    updatedAt: z.string().optional(),
  }),
);
export const doseListSchema: z.ZodType<Dose[]> = z.array(
  z.object({
    medicationId: z.string(),
    name: z.string(),
    dose: z.string(),
    scheduledFor: z.string(),
    timeMin: z.number(),
    status: z.enum(["TAKEN", "SKIPPED", "MISSED"]).nullable(),
  }),
);
export const checkupListSchema: z.ZodType<Checkup[]> = z.array(
  z.object({
    id: z.string(),
    type: z.string(),
    intervalMonths: num,
    lastDoneOn: z.string().nullable(),
    nextDueOn: z.string().nullable(),
    notes: z.string().nullable(),
    updatedAt: z.string().optional(),
  }),
);
export type { CheckIn, Checkup, Dose, Medication, Trend };

/** The check-in fields the phone saves (the shared checkInSchema). */
export type CheckInFields = Partial<Omit<CheckIn, "date" | "logged">>;

/**
 * The health check-in and medicine doses work offline (PRD FR-MOB-04). The
 * check-in is saved whole; an unsent save merges with the next one. Medicines
 * and checkups are added and edited online.
 */
export const saveCheckIn = queueAction<{ date: string; fields: CheckInFields }>("health.checkIn", {
  document: true,
  build: ({ date, fields }) => ({
    method: "PUT",
    path: `/api/health/check-in/${date}`,
    body: fields,
    label: `Health check-in for ${date}`,
  }),
});

export const recordDose = queueAction<{
  medicationId: string;
  name: string;
  scheduledFor: string;
  status: "TAKEN" | "SKIPPED";
}>("medication.dose", {
  build: ({ medicationId, name, scheduledFor, status }) => ({
    method: "PUT",
    path: `/api/medications/${medicationId}/doses`,
    body: { scheduledFor, status },
    label: `${status === "TAKEN" ? "Taken" : "Skipped"}: ${name}`,
  }),
});

const DOSE_PATH = /^\/api\/medications\/([^/]+)\/doses$/;

/** Doses with the ones recorded on this phone and not yet sent. Pure. */
export function withWaitingDoses(
  doses: readonly Dose[],
  waiting: readonly QueuedChange[],
): (Dose & { waiting: boolean })[] {
  const recorded = new Map<string, Dose["status"]>();
  for (const change of waiting) {
    if (change.action !== recordDose.name) continue;
    const id = DOSE_PATH.exec(change.path)?.[1];
    const body = change.body;
    if (!id || body === null || typeof body !== "object") continue;
    const at = "scheduledFor" in body ? body.scheduledFor : null;
    const status = "status" in body ? body.status : null;
    if (typeof at === "string" && (status === "TAKEN" || status === "SKIPPED"))
      recorded.set(`${id}|${at}`, status);
  }
  return doses.map((d) => {
    const status = recorded.get(`${d.medicationId}|${d.scheduledFor}`);
    return status ? { ...d, status, waiting: true } : { ...d, waiting: false };
  });
}
