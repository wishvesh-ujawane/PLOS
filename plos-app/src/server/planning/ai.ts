import "server-only";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { DAY_PARTS, freeSegments, taskHints, type PlanBlock } from "@/lib/planning";
import { buildContext } from "@/server/ai/context";
import { completeJson } from "@/server/ai/gateway";
import { DATA_RULES, dataSection, guardAny } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import { fromMinute, proposalInputs, ruleFill, storeProposal, type ProposalDto } from "./proposals";
import { MAX_REPLAN_CHANGES, validateReplan, type ReplanBlock, type ReplanChange } from "./replan";
import { toPlanBlock } from "./service";

/**
 * AI re-plan (FR-PLN-06; ARCHITECTURE §9.2 large model; replaces the 7.5
 * stub). The model proposes moves of movable blocks and placements of Today's
 * tasks within the owner's waking hours; `validateReplan` keeps only valid
 * ones, and tasks the model left out are placed by the rules, so the day is
 * planned in full; the owner reviews it. If the AI is unavailable, the
 * rule-based fill is offered instead (`FALLBACK`).
 */
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const replanSchema = z.object({
  changes: z
    .array(
      z.object({
        type: z.enum(["move", "place"]),
        blockId: z.string().nullish(),
        taskId: z.string().nullish(),
        start: z.string(),
        end: z.string(),
        reason: z.string().trim().min(3).max(120).catch("Fits better here"),
      }),
    )
    .transform((changes) => changes.slice(0, MAX_REPLAN_CHANGES * 2)),
});

const SYSTEM = `You re-plan the owner's day in PLOS, a personal life organiser.
You may:
- move a block whose "fixed" is false to a better time (keep its length unless there's a reason);
- place one of Today's tasks into free time: an empty gap, or inside a deep work, learning, admin or flex block that has no task; an exercise task may also go inside an exercise block.
Rules:
- Use only the owner's awake hours ("awake"): nothing before they wake up or in their quiet hours.
- Never move fixed, done or already-started blocks. Nothing may start before "now".
- No overlaps, except a task placed inside a focus block.
- Keep meals, commute and rituals where they are unless the owner's notes say otherwise.
- Put each task where it belongs: a task with "goesIn" in that kind of block if the day has one; a task with "partOfDay" inside those hours; a "personal" task never inside work or other focus blocks, only free gaps or flex time.
- Place every task you can. Put demanding tasks in focus time and short ones in small gaps; higher priority (P1 first) and earlier due dates come first.
- Times are 24-hour "HH:MM". Each reason is at most 12 words.
Reply with JSON only: {"changes": [{"type": "move", "blockId", "start", "end", "reason"} | {"type": "place", "taskId", "start", "end", "reason"}]}. Use an empty list if the day is already good.
${DATA_RULES}`;

/** The plan as it will be once these changes are applied. */
function afterChanges(plan: readonly PlanBlock[], changes: readonly ReplanChange[]): PlanBlock[] {
  const next = plan.map((b) => ({ ...b }));
  for (const c of changes) {
    if (c.type === "move") {
      const block = next.find((b) => b.id === c.blockId);
      if (block) Object.assign(block, { startMin: c.startMin, endMin: c.endMin });
    } else {
      next.push({
        id: `__${c.changeId}`,
        startMin: c.startMin,
        endMin: c.endMin,
        kind: c.kind,
        movable: true,
        locked: false,
        done: false,
        taskId: c.taskId,
      });
    }
  }
  return next;
}

export async function replanProposal(
  userId: string,
  date: string,
  now = new Date(),
): Promise<ProposalDto> {
  const { blocks, plan, tasks, awake } = await proposalInputs(
    userId,
    date,
    {},
    { rejectOverlaps: true },
  );
  const fromMin = fromMinute(date, now);
  const replanBlocks: ReplanBlock[] = blocks.map((b) => ({ ...toPlanBlock(b), title: b.title }));

  try {
    const context = await buildContext(userId, { feature: "planning_replan", now });
    const day = {
      date,
      now: fromMin >= 24 * 60 ? "end of day" : clock(fromMin),
      awake: `${clock(awake.startMin)}–${clock(awake.endMin % (24 * 60))}`,
      blocks: replanBlocks.map((b) => ({
        blockId: b.id,
        title: b.title,
        kind: b.kind,
        start: clock(b.startMin),
        end: clock(b.endMin),
        fixed: b.locked || !b.movable,
        done: b.done,
        hasTask: b.taskId !== null,
      })),
      freeTime: freeSegments(plan, Math.max(fromMin, awake.startMin))
        .map((s) => ({ ...s, endMin: Math.min(s.endMin, awake.endMin) }))
        .filter((s) => s.startMin < s.endMin)
        .map((s) => `${clock(s.startMin)}–${clock(s.endMin)}`),
      todayTasks: tasks.map((t) => {
        const hints = taskHints(t.title, t.pillarKey ?? null);
        const part = hints.dayPart ? DAY_PARTS[hints.dayPart] : null;
        return {
          taskId: t.id,
          title: t.title,
          minutes: t.minutes ?? 5,
          priority: t.priority ?? null,
          due: t.dueDate ?? null,
          goesIn: hints.kind,
          partOfDay: part ? `${clock(part.startMin)}–${clock(part.endMin % (24 * 60))}` : null,
          personal: hints.personal,
        };
      }),
    };
    const result = await completeJson({
      feature: "planning_replan",
      size: "large",
      userId,
      schema: replanSchema,
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: [context, dataSection("day_plan", JSON.stringify(day))].join("\n\n"),
        },
      ],
    });
    const changes = validateReplan(
      replanBlocks,
      tasks,
      result.changes.map((c) => ({
        type: c.type,
        blockId: c.blockId ?? undefined,
        taskId: c.taskId ?? undefined,
        start: c.start,
        end: c.end,
        reason: guardAny(c.reason).replaced ? "Fits better here" : c.reason,
      })),
      { fromMin, awake },
    );
    // Tasks the AI left out (or placed where they can't go) are placed by the rules.
    const placed = new Set(changes.flatMap((c) => (c.type === "place" ? [c.taskId] : [])));
    const rest = ruleFill(
      afterChanges(plan, changes),
      tasks.filter((t) => !placed.has(t.id)),
      fromMin,
      awake,
    );
    return storeProposal(
      userId,
      date,
      "planning.replan",
      {
        changes: [...changes, ...rest.changes],
        unplaced: rest.unplaced,
        aiStatus: "OK",
        reason: "AI re-plan",
      },
      now,
    );
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    logger.warn("replan_fallback", { userId, errorCode: error.code });
    return storeProposal(
      userId,
      date,
      "planning.replan",
      {
        ...ruleFill(plan, tasks, fromMin, awake),
        aiStatus: "FALLBACK",
        reason: "AI unavailable; rule-based fill",
      },
      now,
    );
  }
}
