import "server-only";
import { z, type ZodType } from "zod";
import type { PillarKey, Prisma, SourceType } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { formatMinutes, isIsoDate, toDbDate, todayIst } from "@/lib/dates";
import { GOAL_HORIZONS } from "@/lib/goals";
import { PILLAR_KEYS } from "@/lib/pillars";
import { BLOCK_KINDS, WORK_MODES, type WorkMode } from "@/lib/planning";
import { repeatDayOf } from "@/lib/tasks";
import { MAX_GOAL_CRITERIA } from "@/lib/validations/goal";
import { noteCreateSchema } from "@/lib/validations/note";
import { lockFiles } from "@/server/attachments/service";
import { removeLinks } from "@/server/links/remove";
import { routineChangeProblem } from "@/server/planning/routine-rules";

/**
 * Action registry (ARCHITECTURE §9.5). Each type declares its payload schema,
 * how it is applied through the normal data rules (ownership re-checked) and
 * how it is undone. Tiers come from `risk.ts`, never from here or the model.
 * Types that aren't registered can't be applied.
 */
export type ApprovalType = "TASK" | "GOAL" | "MEMORY" | "MONEY" | "HEALTH" | "PEOPLE" | "PLANNING";

export interface ApplyContext {
  userId: string;
  actionId: string;
  tx: Prisma.TransactionClient;
  /** Where the proposal came from (a REVIEW source marks created tasks as REVIEW). */
  sourceType: SourceType;
  /** Tier-1 undo window end; null once approved by the owner (tier 2). */
  undoUntil: Date | null;
}

export interface Applied {
  targetType: string;
  targetId: string;
  undoData?: Prisma.InputJsonValue;
}

export interface ActionDefinition<P> {
  type: string;
  schema: ZodType<P>;
  /** Short title for Approvals and "Why this?". */
  title: (payload: P) => string;
  /** Filter group in Approvals (API §7.16). */
  approvalType: (payload: P) => ApprovalType;
  apply: (ctx: ApplyContext, payload: P) => Promise<Applied>;
  /** Reverses a tier-1 action; throws CONFLICT if the owner changed the target since. */
  undo?: (
    ctx: ApplyContext,
    target: { targetId: string | null; undoData: unknown },
  ) => Promise<void>;
}

const MONEY_HINT = /(₹|\b(buy|pay|invest|sip|loan|emi|borrow|lend|budget|spend)\w*)/i;
const HEALTH_HINT = /\b(medicine|medication|dose|doctor|symptom|lab|blood test|mg)\b/i;

const taskCreate = z
  .object({
    title: z.string().trim().min(1).max(200),
    notes: z.string().max(5000).optional(),
    projectId: z.string().min(1).optional(),
    dueDate: z.string().refine(isIsoDate, "Use a real date (YYYY-MM-DD).").optional(),
    today: z.boolean().optional(),
    priority: z.enum(["P1", "P2", "P3", "P4"]).optional(),
    pillarKey: z.string().optional(),
    personId: z.string().optional(),
    /** A goal plan's task (FR-GOL-04): linked to the goal, which also gives its pillar. */
    goalId: z.string().min(1).optional(),
    repeatRule: z.enum(["NONE", "DAILY", "WEEKLY", "MONTHLY"]).optional(),
    estimateMin: z.number().int().min(5).max(720).optional(),
  })
  .strict();
type TaskCreate = z.infer<typeof taskCreate>;

const taskUndoData = z.object({ updatedAt: z.string() });

const TASK_CREATE: ActionDefinition<TaskCreate> = {
  type: "task.create",
  schema: taskCreate,
  title: (p) => p.title,
  approvalType: (p) =>
    p.personId || p.pillarKey === "RELATIONSHIPS"
      ? "PEOPLE"
      : p.pillarKey === "FINANCE" || MONEY_HINT.test(p.title)
        ? "MONEY"
        : HEALTH_HINT.test(p.title)
          ? "HEALTH"
          : "TASK",
  apply: async ({ userId, actionId, tx, sourceType, undoUntil }, p) => {
    if (p.projectId) {
      const project = await tx.project.findFirst({
        where: { id: p.projectId, userId },
        select: { id: true },
      });
      if (!project) throw new AppError("NOT_FOUND", "The project for this task doesn't exist.");
    }
    if (p.personId) {
      const person = await tx.person.findFirst({
        where: { id: p.personId, userId },
        select: { id: true },
      });
      if (!person) throw new AppError("NOT_FOUND", "The person for this task doesn't exist.");
    }
    const goal = p.goalId
      ? await tx.goal.findFirst({
          where: { id: p.goalId, userId },
          select: { id: true, pillarId: true },
        })
      : null;
    if (p.goalId && !goal) throw new AppError("NOT_FOUND", "The goal for this task doesn't exist.");
    const pillar = p.pillarKey
      ? await tx.pillar.findFirst({
          where: { userId, key: p.pillarKey as PillarKey },
          select: { id: true },
        })
      : null;
    const task = await tx.task.create({
      data: {
        userId,
        title: p.title,
        notes: p.notes ?? null,
        projectId: p.projectId ?? null,
        personId: p.personId ?? null,
        goalId: goal?.id ?? null,
        pillarId: pillar?.id ?? goal?.pillarId ?? null,
        dueDate: p.dueDate ? toDbDate(p.dueDate) : null,
        plannedFor: p.today ? toDbDate(todayIst()) : null,
        priority: p.priority ?? "P3",
        repeatRule: p.repeatRule ?? "NONE",
        repeatDay: repeatDayOf(p.repeatRule ?? "NONE", p.dueDate ?? null),
        estimateMin: p.estimateMin ?? null,
        source: sourceType === "REVIEW" ? "REVIEW" : "AI",
        aiActionId: actionId,
        undoUntil,
      },
      select: { id: true, updatedAt: true },
    });
    return {
      targetType: "task",
      targetId: task.id,
      undoData: { updatedAt: task.updatedAt.toISOString() },
    };
  },
  undo: async ({ userId, tx }, { targetId, undoData }) => {
    if (!targetId) return;
    const task = await tx.task.findFirst({
      where: { id: targetId, userId },
      select: { updatedAt: true },
    });
    if (!task) return; // Already deleted by the owner: nothing to undo.
    const stored = taskUndoData.safeParse(undoData);
    if (!stored.success || task.updatedAt.toISOString() !== stored.data.updatedAt) {
      throw new AppError("CONFLICT", "You've changed this task since, so it can't be undone.");
    }
    await tx.task.delete({ where: { id: targetId } });
    await removeLinks(tx, userId, "task", targetId);
  },
};

const ideaCreate = z.object({ text: z.string().trim().min(1).max(2000) }).strict();
type IdeaCreate = z.infer<typeof ideaCreate>;

/** An idea goes to the inbox (PRD §8.4 tier 1: "create a task or idea"). */
const IDEA_CREATE: ActionDefinition<IdeaCreate> = {
  type: "idea.create",
  schema: ideaCreate,
  title: (p) => p.text,
  approvalType: (p) =>
    MONEY_HINT.test(p.text) ? "MONEY" : HEALTH_HINT.test(p.text) ? "HEALTH" : "TASK",
  apply: async ({ userId, tx }, p) => {
    const item = await tx.inboxItem.create({
      data: { userId, content: p.text },
      select: { id: true, updatedAt: true },
    });
    return {
      targetType: "inbox_item",
      targetId: item.id,
      undoData: { updatedAt: item.updatedAt.toISOString() },
    };
  },
  undo: async ({ userId, tx }, { targetId, undoData }) => {
    if (!targetId) return;
    // Adding a file doesn't change the item itself, and deleting it would delete the file.
    await lockFiles(tx, userId);
    const item = await tx.inboxItem.findFirst({
      where: { id: targetId, userId },
      select: { updatedAt: true, _count: { select: { attachments: true } } },
    });
    if (!item) return;
    const stored = taskUndoData.safeParse(undoData);
    if (
      !stored.success ||
      item.updatedAt.toISOString() !== stored.data.updatedAt ||
      item._count.attachments > 0
    ) {
      throw new AppError("CONFLICT", "You've changed this idea since, so it can't be undone.");
    }
    await tx.inboxItem.delete({ where: { id: targetId } });
    await removeLinks(tx, userId, "inbox", targetId);
  },
};

const goalCreate = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(2000).optional(),
    pillarKey: z.string().optional(),
    horizon: z.enum(GOAL_HORIZONS).optional(),
    targetDate: z.string().refine(isIsoDate, "Use a real date (YYYY-MM-DD).").optional(),
  })
  .strict();
type GoalCreate = z.infer<typeof goalCreate>;

/** Creating goals always needs approval (PRD §8.4 tier 2); measured by hand at first. */
const GOAL_CREATE: ActionDefinition<GoalCreate> = {
  type: "goal.create",
  schema: goalCreate,
  title: (p) => p.title,
  approvalType: () => "GOAL",
  apply: async ({ userId, tx }, p) => {
    const pillar = p.pillarKey
      ? await tx.pillar.findFirst({
          where: { userId, key: p.pillarKey as PillarKey },
          select: { id: true },
        })
      : null;
    const goal = await tx.goal.create({
      data: {
        userId,
        title: p.title,
        description: p.description ?? null,
        pillarId: pillar?.id ?? null,
        horizon: p.horizon ?? "MEDIUM",
        targetDate: p.targetDate ? toDbDate(p.targetDate) : null,
      },
      select: { id: true },
    });
    return { targetType: "goal", targetId: goal.id };
  },
};

const businessStep = z
  .object({
    businessId: z.string().min(1),
    title: z.string().trim().min(1).max(200),
    firstStep: z.string().trim().max(300).optional(),
    effortMin: z.number().int().min(5).max(120),
    slot: z.enum(["WEEKNIGHT", "WEEKEND"]).optional(),
  })
  .strict();
type BusinessStep = z.infer<typeof businessStep>;

/** A next step from the business coach (FR-BIZ-05): accepted → a task linked to the business. */
const BUSINESS_STEP: ActionDefinition<BusinessStep> = {
  type: "business.step",
  schema: businessStep,
  title: (p) => p.title,
  approvalType: (p) => (MONEY_HINT.test(p.title) ? "MONEY" : "TASK"),
  apply: async ({ userId, actionId, tx }, p) => {
    const business = await tx.business.findFirst({
      where: { id: p.businessId, userId },
      select: { id: true },
    });
    if (!business) throw new AppError("NOT_FOUND", "The business for this step doesn't exist.");
    const pillar = await tx.pillar.findFirst({
      where: { userId, key: "BUSINESS" },
      select: { id: true },
    });
    const task = await tx.task.create({
      data: {
        userId,
        title: p.title,
        notes: p.firstStep ? `First step: ${p.firstStep}` : null,
        businessId: p.businessId,
        pillarId: pillar?.id ?? null,
        estimateMin: p.effortMin,
        source: "AI",
        aiActionId: actionId,
      },
      select: { id: true },
    });
    return { targetType: "task", targetId: task.id };
  },
};

const habitStep = z
  .object({
    title: z.string().trim().min(1).max(200),
    details: z.string().trim().max(300).optional(),
    timesPerWeek: z.number().int().min(1).max(7).optional(),
    minutes: z.number().int().min(5).max(120).optional(),
  })
  .strict();
type HabitStep = z.infer<typeof habitStep>;

/** A small habit from the health coach (FR-HLT-05): accepted → a Health habit. */
const HABIT_STEP: ActionDefinition<HabitStep> = {
  type: "habit.step",
  schema: habitStep,
  title: (p) => p.title,
  approvalType: () => "HEALTH",
  apply: async ({ userId, tx }, p) => {
    const pillar = await tx.pillar.findFirst({
      where: { userId, key: "HEALTH" },
      select: { id: true },
    });
    const cadence = [
      p.timesPerWeek ? `${p.timesPerWeek}× a week` : null,
      p.minutes ? `${p.minutes} minutes` : null,
    ]
      .filter(Boolean)
      .join(", ");
    const habit = await tx.habit.create({
      data: {
        userId,
        title: p.title,
        description: [p.details, cadence].filter(Boolean).join(" · ") || null,
        pillarId: pillar?.id ?? null,
      },
      select: { id: true },
    });
    return { targetType: "habit", targetId: habit.id };
  },
};

const goalCriterionCreate = z
  .object({
    goalId: z.string().min(1),
    title: z.string().trim().min(1).max(200),
  })
  .strict();
type GoalCriterionCreate = z.infer<typeof goalCriterionCreate>;

/** A "done when" criterion from a goal plan (FR-GOL-04); the goal keeps at most 20. */
const GOAL_CRITERION_CREATE: ActionDefinition<GoalCriterionCreate> = {
  type: "goal_criterion.create",
  schema: goalCriterionCreate,
  title: (p) => p.title,
  approvalType: () => "GOAL",
  apply: async ({ userId, tx }, p) => {
    const goal = await tx.goal.findFirst({
      where: { id: p.goalId, userId },
      select: { id: true, _count: { select: { criteria: true } } },
    });
    if (!goal) throw new AppError("NOT_FOUND", "The goal for this criterion doesn't exist.");
    if (goal._count.criteria >= MAX_GOAL_CRITERIA) {
      throw new AppError("CONFLICT", `A goal can have at most ${MAX_GOAL_CRITERIA} criteria.`);
    }
    const last = await tx.goalCriterion.aggregate({
      where: { goalId: goal.id },
      _max: { sortOrder: true },
    });
    const criterion = await tx.goalCriterion.create({
      data: {
        userId,
        goalId: goal.id,
        text: p.title,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
      select: { id: true },
    });
    return { targetType: "goal_criterion", targetId: criterion.id };
  },
};

const habitCreate = z
  .object({
    title: z.string().trim().min(1).max(200),
    details: z.string().trim().max(300).optional(),
    pillarKey: z.string().optional(),
    /** ISO weekdays (1 = Monday); none = every day (FR-HAB-02). */
    daysOfWeek: z
      .array(z.number().int().min(1).max(7))
      .max(7)
      .refine((v) => new Set(v).size === v.length, "Pick each day once.")
      .optional(),
    timeMin: z.number().int().min(0).max(1439).optional(),
    minutes: z.number().int().min(5).max(180).optional(),
  })
  .strict();
type HabitCreate = z.infer<typeof habitCreate>;

/** A habit for any pillar, with its days and time (R2a, FR-HAB-02); always approved by the owner. */
const HABIT_CREATE: ActionDefinition<HabitCreate> = {
  type: "habit.create",
  schema: habitCreate,
  title: (p) => p.title,
  approvalType: (p) =>
    p.pillarKey === "HEALTH" || HEALTH_HINT.test(p.title)
      ? "HEALTH"
      : p.pillarKey === "RELATIONSHIPS"
        ? "PEOPLE"
        : p.pillarKey === "FINANCE" || MONEY_HINT.test(p.title)
          ? "MONEY"
          : "TASK",
  apply: async ({ userId, tx }, p) => {
    const pillar = p.pillarKey
      ? await tx.pillar.findFirst({
          where: { userId, key: p.pillarKey as PillarKey },
          select: { id: true },
        })
      : null;
    const last = await tx.habit.aggregate({ where: { userId }, _max: { sortOrder: true } });
    const description = [p.details, p.minutes ? `${p.minutes} minutes` : null]
      .filter(Boolean)
      .join(" · ");
    const habit = await tx.habit.create({
      data: {
        userId,
        title: p.title,
        description: description || null,
        pillarId: pillar?.id ?? null,
        daysOfWeek: [...new Set(p.daysOfWeek ?? [])].sort((a, b) => a - b),
        timeMin: p.timeMin ?? null,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
      select: { id: true },
    });
    return { targetType: "habit", targetId: habit.id };
  },
};

const ROUTINE_DAYS: Record<WorkMode, string> = {
  WFH: "work-from-home days",
  WFO: "office days",
  SATURDAY: "Saturdays",
  SUNDAY: "Sundays",
};

const routineBlock = z
  .object({
    op: z.enum(["add", "move"]),
    workMode: z.enum(WORK_MODES),
    /** The template block to move (op "move"). */
    blockId: z.string().min(1).optional(),
    title: z.string().trim().min(1).max(120),
    kind: z.enum(BLOCK_KINDS),
    startMin: z.number().int().min(0).max(1439),
    endMin: z.number().int().min(1).max(1440),
    /** The habit a new block is for (FR-HAB-02). */
    habitId: z.string().min(1).optional(),
  })
  .strict()
  .refine((p) => p.op === "add" || !!p.blockId, {
    message: "Say which block to move.",
    path: ["blockId"],
  });
type RoutineBlock = z.infer<typeof routineBlock>;

/**
 * A routine change (R2a, FR-PLN-11): add a template block or move a movable
 * one, for one work mode. Never deletes. Days already created keep their copy
 * (FR-PLN-03). Rechecked against the routine as it is when approved.
 */
const ROUTINE_BLOCK: ActionDefinition<RoutineBlock> = {
  type: "routine.block",
  schema: routineBlock,
  title: (p) =>
    `${p.op === "add" ? "Add" : "Move"} '${p.title}' ${p.op === "add" ? "" : "to "}${formatMinutes(
      p.startMin,
    )}–${formatMinutes(p.endMin)} on ${ROUTINE_DAYS[p.workMode]}`,
  approvalType: () => "PLANNING",
  apply: async ({ userId, tx }, p) => {
    const blocks = await tx.templateBlock.findMany({
      where: { userId, workMode: p.workMode },
      select: {
        id: true,
        title: true,
        startMin: true,
        endMin: true,
        kind: true,
        locked: true,
        movable: true,
      },
    });
    const problem = routineChangeProblem(blocks, p);
    if (problem) throw new AppError("CONFLICT", problem);
    const habit = p.habitId
      ? await tx.habit.findFirst({ where: { id: p.habitId, userId }, select: { id: true } })
      : null;
    if (p.habitId && !habit)
      throw new AppError("NOT_FOUND", "The habit for this block doesn't exist.");
    if (p.op === "move") {
      const moved = await tx.templateBlock.update({
        where: { id: p.blockId },
        data: { startMin: p.startMin, endMin: p.endMin },
        select: { id: true },
      });
      return { targetType: "template_block", targetId: moved.id };
    }
    const created = await tx.templateBlock.create({
      data: {
        userId,
        workMode: p.workMode,
        title: p.title,
        kind: p.kind,
        startMin: p.startMin,
        endMin: p.endMin,
        movable: true,
        locked: false,
        habitId: habit?.id ?? null,
      },
      select: { id: true },
    });
    return { targetType: "template_block", targetId: created.id };
  },
};

const personCreate = z
  .object({
    name: z.string().trim().min(1).max(100),
    relationship: z.string().trim().max(60).optional(),
    city: z.string().trim().max(60).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();
type PersonCreate = z.infer<typeof personCreate>;

const findPerson = (tx: Prisma.TransactionClient, userId: string, name: string) =>
  tx.person.findFirst({
    where: { userId, archivedAt: null, name: { equals: name.trim(), mode: "insensitive" } },
    select: { id: true },
  });

/** Someone from an imported profile (FR-ONB-03); about other people, so always tier 2. */
const PERSON_CREATE: ActionDefinition<PersonCreate> = {
  type: "person.create",
  schema: personCreate,
  title: (p) => (p.relationship ? `${p.name} (${p.relationship})` : p.name),
  approvalType: () => "PEOPLE",
  apply: async ({ userId, tx }, p) => {
    // Already in People: approving links to them instead of adding a copy.
    const existing = await findPerson(tx, userId, p.name);
    if (existing) return { targetType: "person", targetId: existing.id };
    const person = await tx.person.create({
      data: {
        userId,
        name: p.name,
        relationship: p.relationship ?? null,
        city: p.city ?? null,
        notes: p.notes ?? null,
      },
      select: { id: true },
    });
    return { targetType: "person", targetId: person.id };
  },
};

const keyDateCreate = z
  .object({
    title: z.string().trim().min(1).max(120),
    date: z.string().refine(isIsoDate, "Use a real date (YYYY-MM-DD)."),
    repeatsYearly: z.boolean().optional(),
    personName: z.string().trim().min(1).max(100).optional(),
  })
  .strict();
type KeyDateCreate = z.infer<typeof keyDateCreate>;

/** A birthday or anniversary from an imported profile; linked to the person once they're in People. */
const KEY_DATE_CREATE: ActionDefinition<KeyDateCreate> = {
  type: "key_date.create",
  schema: keyDateCreate,
  title: (p) => p.title,
  approvalType: () => "PEOPLE",
  apply: async ({ userId, tx }, p) => {
    const person = p.personName ? await findPerson(tx, userId, p.personName) : null;
    const keyDate = await tx.keyDate.create({
      data: {
        userId,
        title: p.title,
        date: toDbDate(p.date),
        repeatsYearly: p.repeatsYearly ?? true,
        personId: person?.id ?? null,
      },
      select: { id: true },
    });
    return { targetType: "key_date", targetId: keyDate.id };
  },
};

// The Library's own rules for each field; a resource is never suggested.
const noteCreate = noteCreateSchema
  .pick({ title: true, body: true, options: true, reasoning: true, expected: true })
  .extend({ kind: z.enum(["NOTE", "DECISION"]), pillarKey: z.enum(PILLAR_KEYS).optional() })
  .strict();
type NoteCreate = z.infer<typeof noteCreate>;

/** A note or decision for the Library (FR-INB-06, FR-LIB-01, FR-LIB-02); always approved first. */
const NOTE_CREATE: ActionDefinition<NoteCreate> = {
  type: "note.create",
  schema: noteCreate,
  title: (p) => p.title,
  approvalType: (p) => {
    // FR-APR-03: about people, money or health is read in full before approving.
    if (p.pillarKey === "RELATIONSHIPS") return "PEOPLE";
    const words = [p.title, p.body, p.options, p.reasoning, p.expected].join("\n");
    if (p.pillarKey === "FINANCE" || MONEY_HINT.test(words)) return "MONEY";
    return p.pillarKey === "HEALTH" || HEALTH_HINT.test(words) ? "HEALTH" : "TASK";
  },
  apply: async ({ userId, tx }, p) => {
    const pillar = p.pillarKey
      ? await tx.pillar.findFirst({ where: { userId, key: p.pillarKey }, select: { id: true } })
      : null;
    const note = await tx.note.create({
      data: {
        userId,
        kind: p.kind,
        title: p.title,
        body: p.body ?? "",
        pillarId: pillar?.id ?? null,
        // As when the owner adds one: only a decision has these (FR-LIB-02).
        ...(p.kind === "DECISION"
          ? {
              options: p.options ?? null,
              reasoning: p.reasoning ?? null,
              expected: p.expected ?? null,
            }
          : {}),
      },
      select: { id: true },
    });
    return { targetType: "note", targetId: note.id };
  },
};

const REGISTRY = new Map<string, ActionDefinition<unknown>>([
  [TASK_CREATE.type, TASK_CREATE as ActionDefinition<unknown>],
  [IDEA_CREATE.type, IDEA_CREATE as ActionDefinition<unknown>],
  [GOAL_CREATE.type, GOAL_CREATE as ActionDefinition<unknown>],
  [GOAL_CRITERION_CREATE.type, GOAL_CRITERION_CREATE as ActionDefinition<unknown>],
  [BUSINESS_STEP.type, BUSINESS_STEP as ActionDefinition<unknown>],
  [HABIT_STEP.type, HABIT_STEP as ActionDefinition<unknown>],
  [HABIT_CREATE.type, HABIT_CREATE as ActionDefinition<unknown>],
  [ROUTINE_BLOCK.type, ROUTINE_BLOCK as ActionDefinition<unknown>],
  [PERSON_CREATE.type, PERSON_CREATE as ActionDefinition<unknown>],
  [KEY_DATE_CREATE.type, KEY_DATE_CREATE as ActionDefinition<unknown>],
  [NOTE_CREATE.type, NOTE_CREATE as ActionDefinition<unknown>],
]);

export function getAction(type: string): ActionDefinition<unknown> | undefined {
  return REGISTRY.get(type);
}

export function registeredTypes(): string[] {
  return [...REGISTRY.keys()];
}
