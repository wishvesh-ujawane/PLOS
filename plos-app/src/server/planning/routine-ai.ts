import "server-only";
import { z } from "zod";
import { formatMinutes } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { weekdaysLabel } from "@/lib/habits";
import { logger } from "@/lib/logger";
import { BLOCK_KINDS, WORK_MODES, type BlockKind, type WorkMode } from "@/lib/planning";
import { buildContext } from "@/server/ai/context";
import { completeJson, isAiConfigured } from "@/server/ai/gateway";
import { DATA_RULES, dataSection } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import {
  approvalsForSource,
  expireSourceProposals,
  proposeAction,
  type ApprovalDto,
} from "@/server/approvals/service";
import {
  acceptRoutineChanges,
  clockToMinutes,
  type ProposedRoutineChange,
  type RoutineBlockLite,
} from "./routine-rules";
import { ensureStarterRoutine, weekdayModes } from "./service";

/**
 * Routine designer (R2a, Ideas #6, PRD FR-PLN-11): proposes up to 6 changes
 * to the day templates (add a block, or move a movable one), each waiting in
 * Approvals (source ROUTINE, tier 2; the routine is the one setting the AI
 * may propose changes to). Without the AI, habits that have a time but no
 * routine block get one where it fits.
 */
const MAX_CHANGES = 6;
const HABIT_BLOCK_MINUTES = 30;

const outputSchema = z.object({
  changes: z
    .array(
      z.object({
        op: z.enum(["add", "move"]),
        workMode: z.enum(WORK_MODES),
        blockId: z.string().nullable().optional(),
        title: z.string().trim().min(1).max(120),
        kind: z.enum(BLOCK_KINDS),
        start: z.string(),
        end: z.string(),
        reason: z.string().trim().min(3).max(200),
      }),
    )
    .max(10),
});

const SYSTEM = `You are the owner's routine designer in PLOS, a personal life organiser. The owner works full time and has a family.
Suggest up to ${MAX_CHANGES} changes to the day templates (one per work mode: WFH, WFO, SATURDAY, SUNDAY) that help the owner live by their priorities, goals and habits: protect exercise and family time, give habits with a time a slot, keep side projects in their window, leave a wind-down before quiet hours.
Each change either adds a block ("add") or moves an existing block that isn't fixed ("move", with its blockId). Never remove blocks. Times are "HH:MM", within one day. A new block may sit inside a deep work, learning, admin or flex block; otherwise it must not overlap other blocks. Fewer, better changes beat many.
No medical advice. Plain words.
Reply with JSON only: {"changes": [{"op", "workMode", "blockId", "title", "kind", "start", "end", "reason"}]}.
${DATA_RULES}`;

interface RoutineFacts {
  blocksByMode: Map<WorkMode, RoutineBlockLite[]>;
  text: string;
  habits: Array<{
    id: string;
    title: string;
    pillarKey: string | null;
    workModes: string[];
    daysOfWeek: number[];
    timeMin: number | null;
    linked: boolean;
  }>;
  modeByWeekday: Record<string, WorkMode>;
}

async function routineFacts(userId: string): Promise<RoutineFacts> {
  await ensureStarterRoutine(userId);
  const [blocks, habits, goals, modes, user] = await Promise.all([
    prisma.templateBlock.findMany({
      where: { userId },
      orderBy: [{ workMode: "asc" }, { startMin: "asc" }],
    }),
    prisma.habit.findMany({
      where: { userId, archivedAt: null },
      include: { pillar: { select: { key: true } } },
    }),
    prisma.goal.findMany({
      where: { userId, archivedAt: null, completedAt: null },
      select: { title: true, pillar: { select: { name: true } } },
      take: 10,
    }),
    weekdayModes(userId),
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { quietStartMin: true, quietEndMin: true },
    }),
  ]);
  const blocksByMode = new Map<WorkMode, RoutineBlockLite[]>(WORK_MODES.map((m) => [m, []]));
  for (const b of blocks) blocksByMode.get(b.workMode)?.push(b);
  const linked = new Set(blocks.map((b) => b.habitId).filter(Boolean));
  const weekdays = Object.entries(modes)
    .map(
      ([day, mode]) =>
        `${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][Number(day) - 1]} ${mode}`,
    )
    .join(", ");
  const text = [
    `Work week: ${weekdays}.`,
    `Quiet hours: ${formatMinutes(user.quietStartMin)} to ${formatMinutes(user.quietEndMin)}.`,
    ...WORK_MODES.map(
      (m) =>
        `${m} template:\n${
          (blocksByMode.get(m) ?? [])
            .map(
              (b) =>
                `- id=${b.id} ${formatMinutes(b.startMin)}–${formatMinutes(b.endMin)} ${b.title} (${b.kind.toLowerCase()}${
                  b.locked || !b.movable ? ", fixed" : ""
                })`,
            )
            .join("\n") || "- empty"
        }`,
    ),
    `Habits: ${
      habits
        .map(
          (h) =>
            `${h.title} (${[
              weekdaysLabel(h.daysOfWeek) || "every day",
              h.timeMin !== null ? `at ${formatMinutes(h.timeMin)}` : "no time",
              linked.has(h.id) ? "has a block" : "no block",
            ].join(", ")})`,
        )
        .join("; ") || "none"
    }.`,
    `Active goals: ${goals.map((g) => `${g.title}${g.pillar ? ` (${g.pillar.name})` : ""}`).join("; ") || "none"}.`,
  ].join("\n");
  return {
    blocksByMode,
    text,
    habits: habits.map((h) => ({
      id: h.id,
      title: h.title,
      pillarKey: h.pillar?.key ?? null,
      workModes: h.workModes,
      daysOfWeek: h.daysOfWeek,
      timeMin: h.timeMin,
      linked: linked.has(h.id),
    })),
    modeByWeekday: modes as Record<string, WorkMode>,
  };
}

interface Change extends ProposedRoutineChange {
  workMode: WorkMode;
  reason: string;
  habitId?: string;
}

async function aiChanges(userId: string, facts: RoutineFacts): Promise<Change[]> {
  const context = await buildContext(userId, { feature: "routine_suggest" });
  const result = await completeJson({
    feature: "routine_suggest",
    size: "large",
    userId,
    schema: outputSchema,
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: [context, dataSection("routine", facts.text)].join("\n\n") },
    ],
  });
  return result.changes.flatMap((c) => {
    const startMin = clockToMinutes(c.start);
    const endMin = clockToMinutes(c.end);
    if (startMin === null || endMin === null) return [];
    return [
      {
        op: c.op,
        workMode: c.workMode,
        ...(c.op === "move" && c.blockId ? { blockId: c.blockId } : {}),
        title: c.title,
        kind: c.kind,
        startMin,
        endMin,
        reason: c.reason,
      },
    ];
  });
}

/** Rule-based: a block for each habit that has a time but no block, on the day types it's for. */
export function habitBlockChanges(facts: Pick<RoutineFacts, "habits" | "modeByWeekday">): Change[] {
  const changes: Change[] = [];
  for (const h of facts.habits) {
    if (h.linked || h.timeMin === null) continue;
    const days = h.daysOfWeek.length > 0 ? h.daysOfWeek : [1, 2, 3, 4, 5, 6, 7];
    const modes = new Set(
      days
        .map((d) => facts.modeByWeekday[String(d)])
        .filter((m): m is WorkMode => !!m && (h.workModes.length === 0 || h.workModes.includes(m))),
    );
    const kind: BlockKind = h.pillarKey === "HEALTH" ? "EXERCISE" : "PERSONAL";
    for (const workMode of WORK_MODES.filter((m) => modes.has(m))) {
      changes.push({
        op: "add",
        workMode,
        title: h.title,
        kind,
        startMin: h.timeMin,
        endMin: Math.min(1440, h.timeMin + HABIT_BLOCK_MINUTES),
        habitId: h.id,
        reason: `Gives '${h.title}' its time in your routine.`,
      });
    }
  }
  return changes;
}

export async function suggestRoutine(
  userId: string,
  now = new Date(),
): Promise<{ proposals: ApprovalDto[]; aiStatus: "OK" | "FALLBACK" }> {
  const facts = await routineFacts(userId);
  let aiStatus: "OK" | "FALLBACK" = "FALLBACK";
  let changes: Change[] = [];
  if (isAiConfigured("large")) {
    try {
      changes = await aiChanges(userId, facts);
      aiStatus = "OK";
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      logger.warn("routine_suggest_fallback", { userId, errorCode: error.code });
    }
  }
  if (aiStatus === "FALLBACK") changes = habitBlockChanges(facts);
  const accepted = acceptRoutineChanges(facts.blocksByMode, changes, MAX_CHANGES);

  await expireSourceProposals(userId, "ROUTINE", null, now);
  for (const c of accepted) {
    const { reason, ...payload } = c;
    await proposeAction(
      userId,
      { type: "routine.block", payload, reason, sourceType: "ROUTINE", sourceId: null },
      now,
    ).catch((err: unknown) => {
      if (!(err instanceof AppError)) throw err;
      logger.warn("routine_change_skipped", { userId, errorCode: err.code });
    });
  }
  const proposals = (await approvalsForSource(userId, "ROUTINE", null)).filter(
    (a) => a.status === "PENDING",
  );
  return { proposals, aiStatus };
}
