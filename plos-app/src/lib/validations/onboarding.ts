import { z } from "zod";

/** Onboarding helpers (PRD FR-ONB-01, FR-ONB-03; API §7.19). Shared by the wizard and the routes. */
export const PROFILE_MAX_CHARS = 50_000;

export const profileImportSchema = z
  .object({
    markdown: z
      .string()
      .trim()
      .min(1, "Add your profile text first.")
      .max(PROFILE_MAX_CHARS, "The profile is too long (50 KB at most)."),
  })
  .strict();
export type ProfileImportInput = z.infer<typeof profileImportSchema>;

const minuteOfDay = z.number().int().min(0).max(1440);
const slotSchema = z
  .object({ startMin: minuteOfDay, endMin: minuteOfDay })
  .strict()
  .refine((s) => s.startMin < s.endMin, { message: "End after it starts.", path: ["endMin"] });

/** Step 4 "Routine": becomes the weekday day templates and quiet hours. */
export const routineSchema = z
  .object({
    wakeMin: minuteOfDay,
    workStartMin: minuteOfDay,
    workEndMin: minuteOfDay,
    sideProjectWeekday: slotSchema.nullable(),
    sideProjectWeekend: slotSchema.nullable(),
    quietStartMin: minuteOfDay,
    quietEndMin: minuteOfDay,
  })
  .strict()
  .refine((r) => r.wakeMin < r.workStartMin, {
    message: "Work starts after you wake up.",
    path: ["workStartMin"],
  })
  .refine((r) => r.workStartMin < r.workEndMin, {
    message: "Work ends after it starts.",
    path: ["workEndMin"],
  });
export type RoutineInput = z.infer<typeof routineSchema>;
export type RoutineSlot = z.infer<typeof slotSchema>;
/** What the profile import could read; the wizard pre-fills the Routine step with it. */
export type RoutineSuggestion = Partial<RoutineInput>;
