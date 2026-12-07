/**
 * AI Planner Patch (M2.6 / ADL #33).
 *
 * Unlike the deprecated `proposeDayPlan` flow (which asked the local LLM
 * to generate the entire day from scratch — too heavy for an 8B model),
 * this entry-point asks Ollama for a SINGLE small edit: add, move, or
 * set priorities. The merged day is pre-built and shown to the model so
 * it only has to reason about one delta.
 *
 * The model must reply with a strict JSON envelope:
 *   { "reply": "<≤400 chars human-readable confirmation>",
 *     "actions": [ <0..3 PlannerPatchAction> ] }
 *
 * If validation fails we retry ONCE with a tighter "your previous reply
 * failed validation" prompt. After that we return reply-only.
 */
import { complete } from "@/lib/ai";
import { getUserAiProvider } from "./userPref";
import {
  plannerPatchEnvelopeSchema,
  type PlannerPatchEnvelope,
  type PlannerPatchAction,
} from "@/lib/validations/planning";
import type { MergedBlock } from "@/lib/planning/merge";
import { minToHHMM } from "@/lib/planning/timeBlocks";
import type { WorkMode } from "@prisma/client";

export class PlannerPatchError extends Error {
  constructor(
    message: string,
    public override readonly cause?: unknown,
  ) {
    super(message);
    this.name = "PlannerPatchError";
  }
}

const SYSTEM_PROMPT = `You are PLOS Planner Patch — a tiny scheduling helper inside the user's Personal Life OS.

Your one job: turn the user's short request into AT MOST THREE small edits to today's plan, and reply with one JSON object.

INPUTS
- Target date and work mode (WFH/WFO/SATURDAY/SUNDAY).
- CURRENT DAY: the user's existing time blocks for that date (already merged from their template + overrides).
- USER REQUEST: a one-line natural-language instruction (e.g. "block 15 min at 6:30pm to call mom", "move my workout to 7am", "make 'ship report' a top priority today").

ALLOWED ACTIONS — pick the smallest set that satisfies the request:
1. add_block       → schedule a NEW block today
     { "type":"add_block", "title":"<≤120 chars>", "startMin":<0..1440>, "endMin":<0..1440>,
       "kind":"DEEP_WORK|MEETING|BREAK|EXERCISE|MEAL|COMMUTE|PERSONAL|RITUAL|ADMIN|LEARNING|SLEEP|FLEX",
       "notes":"<optional, ≤500 chars>", "reason":"<optional, ≤200 chars>" }
2. move_block      → reschedule an existing block
     { "type":"move_block", "targetId":"<id from CURRENT DAY>", "startMin":<0..1440>, "endMin":<0..1440>,
       "reason":"<optional>" }
3. set_priorities  → declare the user's top priorities for today (1..3 items)
     { "type":"set_priorities", "priorities":["…","…"], "reason":"<optional>" }

HARD RULES
- Output ONLY JSON. No markdown fences. No commentary outside the JSON.
- Times are minutes from midnight local. 9:00 = 540. 18:30 = 1110.
- endMin must be strictly greater than startMin.
- A new or moved block must NOT overlap any existing block in CURRENT DAY unless the user explicitly asks to replace one (in which case prefer move_block over add_block).
- If the request is ambiguous or impossible, return zero actions and explain in "reply" why you didn't change anything.
- Keep "reply" short, friendly, second person. Mention the time in 12-hour clock so the user can scan it.
- NEVER invent tasks, projects, or goals the user did not mention.

RESPONSE SHAPE
{ "reply": "<≤400 chars>", "actions": [ <0..3 of the above> ] }
`.trim();

interface PatchOptions {
  userId: string;
  date: string;
  workMode: WorkMode;
  message: string;
  current: MergedBlock[];
  topPriorities: string[];
}

function summariseDay(blocks: MergedBlock[]): string {
  if (blocks.length === 0) return "(no blocks yet)";
  return blocks
    .map(
      (b) =>
        `- id="${b.id}" ${minToHHMM(b.startMin)}-${minToHHMM(b.endMin)} ${b.kind} ${b.locked ? "[LOCKED] " : ""}${b.title}`,
    )
    .join("\n");
}

function buildUserPrompt(opts: PatchOptions): string {
  return [
    `DATE: ${opts.date} (${opts.workMode})`,
    "",
    "CURRENT DAY:",
    summariseDay(opts.current),
    "",
    `CURRENT TOP PRIORITIES: ${opts.topPriorities.length ? opts.topPriorities.join(" | ") : "(none set)"}`,
    "",
    `USER REQUEST: ${opts.message}`,
    "",
    "Respond with the JSON envelope. ONE JSON object. No prose, no markdown.",
  ].join("\n");
}

function extractJson(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) return trimmed;
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fence?.[1]) return fence[1].trim();
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first !== -1 && last > first) return trimmed.slice(first, last + 1);
  return null;
}

function parse(raw: string): PlannerPatchEnvelope | null {
  const candidate = extractJson(raw);
  if (!candidate) return null;
  try {
    const parsed = JSON.parse(candidate);
    const result = plannerPatchEnvelopeSchema.safeParse(parsed);
    if (!result.success) return null;
    return result.data;
  } catch {
    return null;
  }
}

/**
 * Validate an action against the current day — drops any action that would
 * overlap an existing block (other than the one being moved) or has a
 * targetId we can't find. Returns the surviving subset.
 */
function sanitizeActions(
  actions: PlannerPatchAction[],
  current: MergedBlock[],
): { kept: PlannerPatchAction[]; rejections: string[] } {
  const kept: PlannerPatchAction[] = [];
  const rejections: string[] = [];

  // Mutable working copy of the day so successive actions see each other's effects.
  const day = current.map((b) => ({ id: b.id, startMin: b.startMin, endMin: b.endMin, locked: b.locked }));

  function overlapsExisting(start: number, end: number, ignoreId?: string): boolean {
    return day.some(
      (b) => b.id !== ignoreId && start < b.endMin && end > b.startMin,
    );
  }

  for (const a of actions) {
    if (a.type === "add_block") {
      if (a.endMin <= a.startMin) {
        rejections.push(`add_block "${a.title}" rejected: end must be after start`);
        continue;
      }
      if (overlapsExisting(a.startMin, a.endMin)) {
        rejections.push(`add_block "${a.title}" rejected: overlaps an existing block`);
        continue;
      }
      kept.push(a);
      day.push({ id: `new:${kept.length}`, startMin: a.startMin, endMin: a.endMin, locked: false });
    } else if (a.type === "move_block") {
      const target = day.find((b) => b.id === a.targetId);
      if (!target) {
        rejections.push(`move_block rejected: id "${a.targetId}" not in current day`);
        continue;
      }
      if (target.locked) {
        rejections.push(`move_block "${a.targetId}" rejected: block is locked`);
        continue;
      }
      if (a.endMin <= a.startMin) {
        rejections.push(`move_block "${a.targetId}" rejected: end must be after start`);
        continue;
      }
      if (overlapsExisting(a.startMin, a.endMin, a.targetId)) {
        rejections.push(`move_block "${a.targetId}" rejected: would overlap another block`);
        continue;
      }
      kept.push(a);
      target.startMin = a.startMin;
      target.endMin = a.endMin;
    } else if (a.type === "set_priorities") {
      kept.push(a);
    }
  }

  return { kept, rejections };
}

export async function plannerPatch(opts: PatchOptions): Promise<{
  envelope: PlannerPatchEnvelope;
  rejections: string[];
}> {
  const userPrompt = buildUserPrompt(opts);
  // ADL #34: respect per-user provider preference if set.
  const aiProvider = await getUserAiProvider(opts.userId);

  let envelope: PlannerPatchEnvelope | null = null;
  let lastRaw = "";

  try {
    const first = await complete(
      {
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: userPrompt }],
        jsonMode: true,
        temperature: 0.2,
        maxOutputTokens: 700,
      },
      aiProvider,
    );
    lastRaw = first.text;
    envelope = parse(first.text);
  } catch (err) {
    throw new PlannerPatchError(
      err instanceof Error ? err.message : "AI provider failed",
      err,
    );
  }

  if (!envelope) {
    try {
      const retry = await complete(
        {
          system: SYSTEM_PROMPT,
          messages: [
            { role: "user", content: userPrompt },
            { role: "assistant", content: lastRaw },
            {
              role: "user",
              content:
                "Your previous reply failed JSON validation. Return ONLY the JSON envelope, no markdown, no commentary. Match the schema exactly.",
            },
          ],
          jsonMode: true,
          temperature: 0.1,
          maxOutputTokens: 700,
        },
        aiProvider,
      );
      envelope = parse(retry.text);
    } catch (err) {
      throw new PlannerPatchError(
        err instanceof Error ? err.message : "AI retry failed",
        err,
      );
    }
  }

  if (!envelope) {
    throw new PlannerPatchError(
      "The local model couldn't produce a valid plan edit. Try rephrasing, e.g. \"block 15 min at 6pm to call mom\".",
    );
  }

  const { kept, rejections } = sanitizeActions(envelope.actions, opts.current);
  return {
    envelope: { reply: envelope.reply, actions: kept },
    rejections,
  };
}
