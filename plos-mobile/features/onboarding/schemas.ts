import type {
  LifeBoardPreview,
  LifeBoardResult,
  ProfileResult,
} from "@/features/onboarding/use-onboarding";
import { z } from "zod";

/** Onboarding answers (API §7.11, §7.19), typed against the web's shapes. */
const countsSchema = z.object({
  pillars: z.number(),
  focus: z.number(),
  journalDays: z.number(),
  visions: z.number(),
  projects: z.number(),
  inbox: z.number(),
  reviews: z.number(),
});

export const lifeBoardPreviewSchema: z.ZodType<LifeBoardPreview> = z.object({
  id: z.string(),
  counts: countsSchema,
  notices: z.array(z.string()),
});

export const lifeBoardResultSchema: z.ZodType<LifeBoardResult> = z.object({
  created: countsSchema,
});

const slot = z.object({ startMin: z.number(), endMin: z.number() }).nullable();

export const profileResultSchema = z.object({
  proposals: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["ACTION", "MEMORY"]),
      type: z.string(),
      title: z.string(),
    }),
  ),
  routine: z
    .object({
      wakeMin: z.number().optional(),
      workStartMin: z.number().optional(),
      workEndMin: z.number().optional(),
      sideProjectWeekday: slot.optional(),
      sideProjectWeekend: slot.optional(),
      quietStartMin: z.number().optional(),
      quietEndMin: z.number().optional(),
    })
    .nullable(),
  aiStatus: z.literal("OK"),
}) satisfies z.ZodType<ProfileResult>;
export type ProfileImport = z.infer<typeof profileResultSchema>;
