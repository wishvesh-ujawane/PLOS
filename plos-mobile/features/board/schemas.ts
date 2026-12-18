import { PILLAR_KEYS } from "@/lib/pillars";
import { BLOCK_KINDS } from "@/lib/planning";
import { z } from "zod";

/**
 * The Board answer (GET /api/board, API §7.3), checked on arrival. The web
 * declares it inside its page, so the shape follows API.md; only the fields
 * the phone shows are read.
 */
const rankedItemSchema = z.object({
  candidateKey: z.string(),
  kind: z.enum(["TASK", "GOAL_GAP", "KEY_DATE", "NUDGE"]),
  refId: z.string(),
  title: z.string(),
  pillarKey: z.string().nullable(),
  reason: z.string(),
  effortMin: z.number(),
  linkUrl: z.string().nullable(),
  why: z.array(
    z.object({
      factor: z.string(),
      text: z.string(),
      effect: z.enum(["up", "down", "neutral"]),
    }),
  ),
});

export const boardSchema = z.object({
  date: z.string(),
  dayStarted: z.boolean(),
  alerts: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      body: z.string(),
      linkUrl: z.string().nullable(),
    }),
  ),
  alertCount: z.number(),
  dailyEntry: z
    .object({ oneThing: z.string().nullable(), oneThingDone: z.boolean(), updatedAt: z.string() })
    .nullable(),
  oneThingSuggestion: z.string().nullable(),
  doNow: z.array(rankedItemSchema),
  today: z.array(rankedItemSchema),
  dayBlocks: z.array(
    z.object({
      id: z.string(),
      startMin: z.number(),
      endMin: z.number(),
      title: z.string(),
      kind: z.enum(BLOCK_KINDS),
      done: z.boolean(),
      containerId: z.string().nullable(),
    }),
  ),
  progress: z.object({
    tasks: z.object({ done: z.number(), total: z.number() }),
    overdue: z.number(),
    blocks: z.object({ done: z.number(), total: z.number() }),
    habits: z.object({ done: z.number(), due: z.number(), longestStreak: z.number() }),
  }),
  approvals: z.object({
    count: z.number(),
    top: z.array(z.object({ id: z.string(), title: z.string(), reason: z.string().nullable() })),
  }),
  pillars: z.array(
    z.object({
      id: z.string(),
      key: z.enum(PILLAR_KEYS),
      name: z.string(),
      score: z.number().nullable(),
      scoreDelta: z.number().nullable(),
      headlineSignal: z.string().nullable(),
      nextText: z.string().nullable(),
    }),
  ),
  focus: z.object({ dayNumber: z.number() }).nullable(),
  keyDates: z.array(
    z.object({
      keyDate: z.object({ id: z.string(), title: z.string(), personId: z.string().nullable() }),
      daysAway: z.number(),
    }),
  ),
  aiStatus: z.enum(["OK", "FALLBACK"]),
  jobsStopped: z.boolean(),
  backupOverdue: z.boolean(),
});

export type Board = z.infer<typeof boardSchema>;
export type RankedItem = Board["doNow"][number];
