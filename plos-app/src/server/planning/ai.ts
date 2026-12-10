import "server-only";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { freeSegments } from "@/lib/planning";
import { buildContext } from "@/server/ai/context";
import { completeJson } from "@/server/ai/gateway";
import { DATA_RULES, dataSection, guardAny } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import { fromMinute, proposalInputs, ruleFill, storeProposal, type ProposalDto } from "./proposals";
import { MAX_REPLAN_CHANGES, validateReplan, type ReplanBlock } from "./replan";
import { toPlanBlock } from "./service";

/**
 * AI re-plan (FR-PLN-06; ARCHITECTURE §9.2 large model; replaces the 7.5
 * stub). The model proposes moves of movable blocks and placements of Today's
 * tasks; `validateReplan` keeps only valid ones; the owner reviews them. If the
 * AI is unavailable, the rule-based fill is offered instead (`FALLBACK`).
 */
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const replanSchema = z.object({
  changes: z
    .array(
      z.object({
        type: z.enum(["move", "place"]),
        blockId: z.string().optional(),
        taskId: z.string().optional(),
        start: z.string(),
        end: z.string(),
        reason: z.string().trim().min(3).max(120),
      }),
    )
    .max(MAX_REPLAN_CHANGES * 2),
});

const SYSTEM = `You re-plan the owner's day in PLOS, a personal life organiser.
You may:
- move a block whose "fixed" is false to a better time (keep its length unless there's a reason);
- place one of Today's tasks into free time: an empty gap, or inside a deep work, learning, admin or flex block that has no task; an exercise task may also go inside an exercise block.
Rules:
- Never move fixed, done or already-started blocks. Nothing may start before "now".
- No overlaps, except a task placed inside a focus block.
- Keep meals, commute and rituals where they are unless the owner's notes say otherwise.
- Put each task where it belongs: exercise in the exercise block if there is one; a task that names a part of the day ("morning walk") in that part of the day; personal tasks (exercise, health, family, home) never inside work or other focus blocks.
- Put demanding tasks in focus time, short ones in small gaps, and respect due dates and priority.
- Times are 24-hour "HH:MM". Each reason is at most 12 words.
Reply with JSON only: {"changes": [{"type": "move", "blockId", "start", "end", "reason"} | {"type": "place", "taskId", "start", "end", "reason"}]}. Use an empty list if the day is already good.
${DATA_RULES}`;

export async function replanProposal(
  userId: string,
  date: string,
  now = new Date(),
): Promise<ProposalDto> {
  const { blocks, plan, tasks } = await proposalInputs(userId, date, {}, { rejectOverlaps: true });
  const fromMin = fromMinute(date, now);
  const replanBlocks: ReplanBlock[] = blocks.map((b) => ({ ...toPlanBlock(b), title: b.title }));

  try {
    const context = await buildContext(userId, { feature: "planning_replan", now });
    const day = {
      date,
      now: fromMin >= 24 * 60 ? "end of day" : clock(fromMin),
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
      freeTime: freeSegments(plan, fromMin).map((s) => `${clock(s.startMin)}–${clock(s.endMin)}`),
      todayTasks: tasks.map((t) => ({ taskId: t.id, title: t.title, minutes: t.minutes ?? 5 })),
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
        ...c,
        reason: guardAny(c.reason).replaced ? "Fits better here" : c.reason,
      })),
      { fromMin },
    );
    const placed = new Set(changes.flatMap((c) => (c.type === "place" ? [c.taskId] : [])));
    return storeProposal(
      userId,
      date,
      "planning.replan",
      {
        changes,
        unplaced: tasks.filter((t) => !placed.has(t.id)).map((t) => t.id),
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
        ...ruleFill(plan, tasks, fromMin),
        aiStatus: "FALLBACK",
        reason: "AI unavailable; rule-based fill",
      },
      now,
    );
  }
}
