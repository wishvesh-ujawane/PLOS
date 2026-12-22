import { LIFE_EVENT_KINDS } from "@/lib/validations/profile";
import { z } from "zod";

/** About me (API §7.3). The web's shapes are page-local, so these follow API.md. */
const author = z.enum(["RULES", "AI", "OWNER"]);

export const profileSectionSchema = z.object({
  id: z.string(),
  key: z.string(),
  pillarKey: z.string().nullable(),
  title: z.string(),
  facts: z.array(z.object({ code: z.string(), text: z.string(), link: z.string().optional() })),
  summary: z.string().nullable(),
  summaryAuthor: author.nullable(),
  summaryUpdatedAt: z.string().nullable(),
  ownerNotes: z.string().nullable(),
  version: z.number(),
});
export type ProfileSection = z.infer<typeof profileSectionSchema>;

export const lifeEventSchema = z.object({
  id: z.string(),
  date: z.string(),
  title: z.string(),
  kind: z.enum(LIFE_EVENT_KINDS),
  pillarId: z.string().nullable(),
  notes: z.string().nullable(),
  updatedAt: z.string().optional(),
});
export type LifeEvent = z.infer<typeof lifeEventSchema>;

export const profileSchema = z.object({
  sections: z.array(profileSectionSchema),
  lifeEvents: z.array(lifeEventSchema),
  aiStatus: z.string(),
});

export const revisionListSchema = z.array(
  z.object({
    id: z.string(),
    version: z.number(),
    author,
    reason: z.string().nullable(),
    createdAt: z.string(),
  }),
);
export type Revision = z.infer<typeof revisionListSchema>[number];

export const refreshSchema = z.object({ aiStatus: z.enum(["OK", "FALLBACK"]) });

/** Worded as on the web (features/profile/ProfilePage.tsx). */
export const LIFE_EVENT_LABELS: Record<LifeEvent["kind"], string> = {
  FAMILY: "Family",
  HOME: "Home",
  WORK: "Work",
  HEALTH: "Health",
  MONEY: "Money",
  EDUCATION: "Education",
  MOVE: "Move",
  OTHER: "Other",
};
