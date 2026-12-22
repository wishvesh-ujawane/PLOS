import { GOAL_HORIZONS, type GoalStatus } from "@/lib/goals";
import { HEALTH_METRICS } from "@/lib/health";
import { goalUpdateSchema, type GoalUpdateInput } from "@/lib/validations/goal";
import { z } from "zod";
import type { QueuedChange } from "~/lib/sync/outbox";
import { definedOnly, type EditRule } from "~/lib/sync/overlay";
import { madeOn, queueAction } from "~/lib/sync/registry";

/** Goals (API §7.6). The web declares the shape in its page, so it follows API.md here. */
export const goalSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  pillarId: z.string().nullable(),
  horizon: z.enum(GOAL_HORIZONS),
  targetDate: z.string().nullable(),
  measure: z.string(),
  unit: z.string().nullable(),
  targetValue: z.number().nullable(),
  currentValue: z.number().nullable(),
  progress: z.number(),
  habitId: z.string().nullable(),
  businessKpiId: z.string().nullable(),
  healthMetric: z.enum(HEALTH_METRICS).nullable(),
  criteria: z.array(z.object({ id: z.string(), text: z.string(), metAt: z.string().nullable() })),
  completedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  status: z.enum(["ON_TRACK", "AT_RISK", "OFF_TRACK"]).nullable(),
  updatedAt: z.string().optional(),
});
export const goalListSchema = z.array(goalSchema);
export type Goal = z.infer<typeof goalSchema>;
export type { GoalStatus };

/**
 * Edits to goals work offline (PRD FR-MOB-04): fields, progress, done,
 * archive, and ticking a "done when" criterion. Creating, deleting, adding or
 * removing a criterion and the AI planner are online-only.
 */
export const editGoal = queueAction<{
  id: string;
  title: string;
  patch: GoalUpdateInput;
  /** The goal as the form showed it; left out by quick actions. */
  from?: Goal;
}>("goal.update", {
  build: ({ id, title, patch, from }) => ({
    method: "PATCH",
    path: `/api/goals/${id}`,
    body: patch,
    label: `Goal: ${title}`,
    ...madeOn(from, patch),
  }),
});

export const setCriterionMet = queueAction<{ id: string; text: string; met: boolean }>(
  "goalCriterion.met",
  {
    build: ({ id, text, met }) => ({
      method: "PATCH",
      path: `/api/goal-criteria/${id}`,
      body: { met },
      label: `Done when: ${text}`,
    }),
  },
);

export const goalEdits: EditRule<Goal> = {
  action: editGoal.name,
  path: /^\/api\/goals\/([^/]+)$/,
  patch: (body) => {
    const parsed = goalUpdateSchema.safeParse(body);
    if (!parsed.success) return null;
    const { completed, archived, ...fields } = parsed.data;
    const now = new Date().toISOString();
    return {
      ...definedOnly({
        title: fields.title,
        description: fields.description,
        pillarId: fields.pillarId,
        horizon: fields.horizon,
        targetDate: fields.targetDate,
        unit: fields.unit,
        targetValue: fields.targetValue,
        currentValue: fields.currentValue,
        progress: fields.progress,
      }),
      ...(completed !== undefined ? { completedAt: completed ? now : null } : {}),
      ...(archived !== undefined ? { archivedAt: archived ? now : null } : {}),
    };
  },
};

const CRITERION_PATH = /^\/api\/goal-criteria\/([^/]+)$/;

/** Goals with criteria ticked on this phone and not yet sent. Pure. */
export function withWaitingCriteria<G extends Pick<Goal, "criteria">>(
  goals: readonly G[],
  waiting: readonly QueuedChange[],
): G[] {
  const met = new Map<string, { met: boolean; at: string }>();
  for (const change of waiting) {
    if (change.action !== setCriterionMet.name) continue;
    const id = CRITERION_PATH.exec(change.path)?.[1];
    const body = change.body;
    if (
      id &&
      body !== null &&
      typeof body === "object" &&
      "met" in body &&
      typeof body.met === "boolean"
    ) {
      met.set(id, { met: body.met, at: change.createdAt });
    }
  }
  if (met.size === 0) return [...goals];
  return goals.map((g) => ({
    ...g,
    criteria: g.criteria.map((c) => {
      const tick = met.get(c.id);
      return tick ? { ...c, metAt: tick.met ? (c.metAt ?? tick.at) : null } : c;
    }),
  }));
}
