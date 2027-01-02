import "server-only";
import { z, type ZodType } from "zod";
import { addDays, diffDays, todayIst } from "@/lib/dates";
import { logger } from "@/lib/logger";
import { formatMoneyRounded } from "@/lib/money";
import { NOTE_KINDS } from "@/lib/notes";
import { PROJECT_STAGES } from "@/lib/projects";
import { getBusiness, listBusinesses } from "@/server/businesses/service";
import { getBudgets, spendingByCategory } from "@/server/finance/service";
import { listGoals } from "@/server/goals/service";
import { habitProgress, habitStatuses } from "@/server/habits/service";
import { rangeHealth } from "@/server/health/service";
import { searchMemories } from "@/server/memory/service";
import { listProjects } from "@/server/projects/service";
import { listPeople, upcomingKeyDates } from "@/server/relations/service";
import { listTasks } from "@/server/tasks/service";
import { rankByWords, searchWords } from "../search";
import type { AiToolCall, AiToolSpec } from "../types";
import { searchJournal } from "./journal";
import { searchLibrary } from "./library";

/**
 * Read-only data tools for chat (ARCHITECTURE §9.9, FR-CHT-04). Each is a
 * Zod-typed wrapper over a service, always called with the session's user,
 * returning a small summary with money rounded. Every item has the `link` of
 * its PLOS page, so the reply can cite it. At most 3 calls per turn (enforced
 * by the chat loop), 5 s each. The health tool is offered only in health
 * conversations.
 */
export const TOOL_TIMEOUT_MS = 5_000;
export const MAX_TOOL_CALLS = 3;

const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .describe("Month as YYYY-MM");

interface ToolDefinition<A> {
  name: string;
  description: string;
  /** What the chat shows while it runs ("Looking up spending…"). */
  label: string;
  schema: ZodType<A>;
  /** Offered only when the conversation is about health (ARCHITECTURE §9.4). */
  healthOnly?: boolean;
  /** `memoryIds`: where a tool reports the memories its result holds. */
  run: (userId: string, args: A, today: string, memoryIds: string[]) => Promise<unknown>;
}

// Each tool is typed by its own schema; the list stores them erased, and
// `runTool` only passes a tool the output of that same tool's schema.
function define<A>(tool: ToolDefinition<A>): ToolDefinition<unknown> {
  return tool as ToolDefinition<unknown>;
}

const TOOLS: ToolDefinition<unknown>[] = [
  define({
    name: "get_spending",
    description:
      "The owner's spending by category for a month (from imported bank data). Optionally one category.",
    label: "Looking up spending",
    schema: z.object({ month, category: z.string().max(60).optional() }).strict(),
    run: async (userId, args) => {
      const rows = await spendingByCategory(userId, args.month);
      const wanted = args.category?.toLowerCase();
      return {
        month: args.month,
        categories: rows
          .filter((r) => !wanted || r.category.toLowerCase().includes(wanted))
          .slice(0, 15)
          .map((r) => ({
            category: r.category,
            spent: formatMoneyRounded(r.amount),
            link: "/finance?tab=transactions",
          })),
      };
    },
  }),
  define({
    name: "get_budget_status",
    description:
      "Planned vs actual for each line of the owner's spending and income plan in a month.",
    label: "Checking your budget",
    schema: z.object({ month }).strict(),
    run: async (userId, args) => ({
      month: args.month,
      lines: (await getBudgets(userId, args.month)).slice(0, 20).map((l) => ({
        line: l.name,
        kind: l.section === "OUTFLOW" ? "spending" : "income",
        planned: formatMoneyRounded(l.planned),
        actual: formatMoneyRounded(l.actual),
        link: "/finance?tab=budgets",
      })),
    }),
  }),
  define({
    name: "get_goal_status",
    description: "Progress and status of the owner's goals, or one goal by id.",
    label: "Checking your goals",
    schema: z.object({ goalId: z.string().max(40).optional() }).strict(),
    run: async (userId, args) => ({
      goals: (await listGoals(userId))
        .filter((g) => !args.goalId || g.id === args.goalId)
        .slice(0, 15)
        .map((g) => ({
          id: g.id,
          title: g.title,
          progress: g.progress,
          status: g.completedAt ? "DONE" : (g.status ?? "NO_TARGET_DATE"),
          targetDate: g.targetDate,
          link: "/goals",
        })),
    }),
  }),
  define({
    name: "get_tasks",
    description: "The owner's open tasks: today, this week, overdue, or all.",
    label: "Looking at your tasks",
    schema: z.object({ filter: z.enum(["today", "week", "overdue", "all"]) }).strict(),
    run: async (userId, args, today) => {
      const views = { today: "TODAY", week: "WEEK", overdue: "OVERDUE", all: "ALL" } as const;
      const { items } = await listTasks(userId, { view: views[args.filter], limit: 25 }, today);
      return {
        tasks: items.map((t) => ({
          title: t.title,
          priority: t.priority,
          dueDate: t.dueDate,
          today: t.plannedFor === today,
          link: "/tasks",
        })),
      };
    },
  }),
  define({
    name: "get_habits_summary",
    description: "The owner's habits: streaks, what's done today, and the last few days.",
    label: "Checking your habits",
    schema: z.object({ days: z.number().int().min(1).max(7).optional() }).strict(),
    run: async (userId, args, today) => {
      const [statuses, progress] = await Promise.all([
        habitStatuses(userId, { today }),
        habitProgress(userId, today),
      ]);
      return {
        habits: statuses.slice(0, 20).map((s) => ({
          name: s.habit.title,
          streak: s.before + (s.doneToday ? 1 : 0),
          dueToday: s.dueToday,
          doneToday: s.doneToday,
          link: "/habits",
        })),
        lastDays: progress.week.slice(-(args.days ?? 7)),
      };
    },
  }),
  define({
    name: "get_upcoming_dates",
    description: "Birthdays, anniversaries and other key dates coming up.",
    label: "Checking upcoming dates",
    schema: z.object({ days: z.number().int().min(1).max(60) }).strict(),
    run: async (userId, args, today) => ({
      until: addDays(today, args.days),
      dates: (await upcomingKeyDates(userId, args.days, today)).slice(0, 15).map((k) => ({
        title: k.keyDate.title,
        date: k.nextOccurrence,
        daysAway: k.daysAway,
        link: k.keyDate.personId ? `/relations/${k.keyDate.personId}` : "/relations",
      })),
    }),
  }),
  define({
    name: "get_business_kpis",
    description:
      "The owner's side businesses: stage, KPIs (latest week vs target) and the last 30 days' income and profit. Optionally one business by id.",
    label: "Checking your businesses",
    schema: z.object({ businessId: z.string().max(40).optional() }).strict(),
    run: async (userId, args, today) => {
      const { items, secondIncome } = await listBusinesses(userId, { today });
      const wanted = items.filter((b) => !args.businessId || b.id === args.businessId).slice(0, 8);
      const details = await Promise.all(wanted.map((b) => getBusiness(userId, b.id, today)));
      return {
        secondIncome: {
          last30Days: formatMoneyRounded(secondIncome.last30Days),
          monthlyTarget: secondIncome.target ? formatMoneyRounded(secondIncome.target) : null,
        },
        businesses: wanted.map((b, i) => ({
          id: b.id,
          name: b.name,
          stage: b.stage,
          status: b.status,
          incomeLast30: formatMoneyRounded(b.incomeLast30),
          profitLast30: formatMoneyRounded(b.profitLast30),
          kpis: (details[i]?.kpis ?? []).map((k) => ({
            name: k.name,
            unit: k.unit,
            latest: k.entries.at(-1)?.value ?? null,
            target: k.target,
          })),
          link: `/businesses/${b.id}`,
        })),
      };
    },
  }),
  define({
    name: "get_health_summary",
    description:
      "The owner's health logs for the last days: check-in days, average sleep and steps, workouts and the latest weight. Wellness only.",
    label: "Checking your health logs",
    healthOnly: true,
    schema: z.object({ days: z.number().int().min(1).max(30).optional() }).strict(),
    run: async (userId, args, today) => {
      const days = args.days ?? 7;
      const h = await rangeHealth(userId, addDays(today, -(days - 1)), today);
      return {
        days,
        checkInDays: h.checkInDays,
        averageSleepHours: h.sleepAverage,
        averageSteps: h.stepsAverage === null ? null : Math.round(h.stepsAverage),
        workoutDays: h.workoutDays,
        latestWeightKg: h.latestWeight,
        link: "/health",
      };
    },
  }),
  define({
    name: "search_memories",
    description:
      "Search what PLOS remembers about the owner. Use a few key words; the best matches come first.",
    label: "Searching memory",
    schema: z.object({ query: z.string().trim().min(2).max(100) }).strict(),
    run: async (userId, args, _today, memoryIds) => {
      const found = await searchMemories(userId, args.query, 10);
      memoryIds.push(...found.map((m) => m.id));
      return {
        memories: found.map((m) => ({
          content: m.content,
          kind: m.kind,
          link: `/settings/memory?item=${m.id}`,
        })),
      };
    },
  }),
  define({
    name: "search_library",
    description:
      "Search the owner's Library: their notes, their decisions (with the reasons, and what happened when they looked back), saved resources and the text in their files. Use it for what they wrote down or decided. Use a few key words; the best matches come first.",
    label: "Searching your Library",
    schema: z
      .object({ query: z.string().trim().min(2).max(100), kind: z.enum(NOTE_KINDS).optional() })
      .strict(),
    run: (userId, args) => searchLibrary(userId, args.query, args.kind),
  }),
  define({
    name: "get_projects",
    description:
      "The owner's projects: stage, open and finished tasks. Optionally one stage (FOCUS = working on now).",
    label: "Looking at your projects",
    schema: z.object({ stage: z.enum(PROJECT_STAGES).optional() }).strict(),
    run: async (userId, args) => {
      const { items } = await listProjects(userId, args.stage ? { stage: args.stage } : {});
      return {
        projects: items
          .filter((p) => args.stage || p.stage !== "ARCHIVED")
          .slice(0, 15)
          .map((p) => ({
            title: p.title,
            stage: p.stage,
            type: p.type,
            openTasks: p.taskCounts.open,
            doneTasks: p.taskCounts.done,
            link: `/projects/${p.id}`,
          })),
      };
    },
  }),
  define({
    name: "get_people",
    description:
      "People in the owner's relationships list: relationship, days since the last contact and how often the owner wants to be in touch. Optionally by name or relationship.",
    label: "Checking your people list",
    schema: z.object({ query: z.string().trim().min(1).max(60).optional() }).strict(),
    run: async (userId, args, today) => {
      const people = await listPeople(userId, { today });
      const found = args.query
        ? rankByWords(people, (p) => `${p.name} ${p.relationship ?? ""}`, searchWords(args.query))
        : people;
      // Name and relationship only (ARCHITECTURE §9.4): never the city or the notes.
      return {
        people: found.slice(0, 30).map((p) => ({
          name: p.name,
          relationship: p.relationship,
          daysSinceContact: p.lastContactOn ? diffDays(p.lastContactOn, today) : null,
          wantsContactEveryDays: p.contactEveryDays,
          link: `/relations/${p.id}`,
        })),
      };
    },
  }),
  define({
    name: "search_journal",
    description:
      "Search the owner's journal for a few key words; returns short excerpts with their dates. Works only when the owner lets the AI read the journal.",
    label: "Searching your journal",
    schema: z.object({ query: z.string().trim().min(2).max(100) }).strict(),
    run: (userId, args) => searchJournal(userId, args.query),
  }),
];

const BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

export function toolSpecs(options: { health?: boolean } = {}): AiToolSpec[] {
  return TOOLS.filter((t) => !t.healthOnly || options.health).map((t) => ({
    name: t.name,
    description: t.description,
    parameters: z.toJSONSchema(t.schema),
  }));
}

export function toolLabel(name: string): string {
  return BY_NAME.get(name)?.label ?? "Looking something up";
}

class ToolTimeout extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ToolTimeout()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Runs one tool call for `userId`. Always returns JSON text for the model: a
 * bad name, bad arguments, a time-out or a failure become `{ "error": … }`
 * (failures are logged by tool name), so the model can answer without it.
 */
export async function runTool(
  userId: string,
  call: AiToolCall,
  now = new Date(),
  options: { health?: boolean; memoryIds?: string[] } = {},
): Promise<string> {
  const tool = BY_NAME.get(call.name);
  if (!tool || (tool.healthOnly && !options.health))
    return JSON.stringify({ error: "Unknown tool." });
  let raw: unknown;
  try {
    raw = JSON.parse(call.arguments || "{}");
  } catch {
    return JSON.stringify({ error: "Arguments weren't valid JSON." });
  }
  const args = tool.schema.safeParse(raw);
  if (!args.success) return JSON.stringify({ error: "Arguments didn't match the tool's schema." });
  try {
    const memoryIds: string[] = [];
    const result = await withTimeout(
      tool.run(userId, args.data, todayIst(now), memoryIds),
      TOOL_TIMEOUT_MS,
    );
    // Only now: a result that came too late never reached the model.
    options.memoryIds?.push(...memoryIds);
    return JSON.stringify(result);
  } catch (error) {
    const timedOut = error instanceof ToolTimeout;
    logger.warn("chat_tool_failed", {
      userId,
      feature: call.name,
      outcome: timedOut ? "timeout" : error instanceof Error ? error.name : "unknown",
    });
    return JSON.stringify({ error: timedOut ? "The lookup took too long." : "The lookup failed." });
  }
}
