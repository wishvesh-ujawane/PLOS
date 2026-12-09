/**
 * Chat reply envelope (ARCHITECTURE §9.3, §5.5). The reply streams as text and
 * may end with one fenced block of proposed actions:
 *
 *   ```actions
 *   [{ "type": "task.create", "payload": { … }, "reason": "…" }]
 *   ```
 *
 * The block is never shown: `ActionBlockSplitter` passes text through while
 * holding back anything that could be the start of the fence. Pure module.
 */
import { z } from "zod";
import { PILLAR_KEYS, type PillarKey } from "@/lib/pillars";

export const ACTIONS_FENCE = "```actions";
export const MAX_ACTIONS = 5;

export class ActionBlockSplitter {
  private pending = "";
  private block: string | null = null;

  /** Adds streamed text; returns the part that is safe to show now. */
  push(text: string): string {
    if (this.block !== null) {
      this.block += text;
      return "";
    }
    this.pending += text;
    const at = this.pending.indexOf(ACTIONS_FENCE);
    if (at >= 0) {
      const visible = this.pending.slice(0, at);
      this.block = this.pending.slice(at + ACTIONS_FENCE.length);
      this.pending = "";
      return visible;
    }
    // Keep back a tail that might be the beginning of the fence.
    let keep = 0;
    for (let k = Math.min(ACTIONS_FENCE.length - 1, this.pending.length); k > 0; k -= 1) {
      if (ACTIONS_FENCE.startsWith(this.pending.slice(-k))) {
        keep = k;
        break;
      }
    }
    const visible = this.pending.slice(0, this.pending.length - keep);
    this.pending = this.pending.slice(this.pending.length - keep);
    return visible;
  }

  /** Ends the stream: the rest of the visible text, and the raw block (if any). */
  finish(): { tail: string; block: string | null } {
    if (this.block === null) return { tail: this.pending, block: null };
    return { tail: "", block: this.block.replace(/```\s*$/, "").trim() };
  }
}

const proposedAction = z.object({
  type: z.string().min(1).max(60),
  payload: z.record(z.string(), z.unknown()),
  reason: z.string().max(300).optional(),
});
export type ProposedAction = z.infer<typeof proposedAction>;

/** The block's actions; anything malformed is ignored (the reply still stands). */
export function parseActionBlock(block: string | null): ProposedAction[] {
  if (!block) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(block);
  } catch {
    return [];
  }
  const list = Array.isArray(raw) ? raw : [raw];
  return list.slice(0, MAX_ACTIONS).flatMap((item) => {
    const parsed = proposedAction.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

const PILLAR_WORDS: Record<PillarKey, RegExp> = {
  HEALTH:
    /\b(health|sleep\w*|workouts?|gym|run(ning)?|walk\w*|diet|weight|doctor|medicine\w*|steps|exercis\w*|fitness|check-?ups?)\b/i,
  FINANCE:
    /(₹|\b(money|spend\w*|spent|budget\w*|salary|invest\w*|loans?|emi|savings?|expenses?|net worth|sip|bank)\b)/i,
  CAREER: /\b(work|job|office|career|manager|promotion|interviews?|colleagues?|appraisal)\b/i,
  BUSINESS: /\b(business\w*|startup|side project|revenue|customers?|launch\w*|clients?)\b/i,
  RELATIONSHIPS:
    /\b(wife|husband|partner|family|friends?|kids?|children|mother|father|parents?|birthdays?|anniversar\w*)\b/i,
  LEARNING: /\b(learn\w*|course|books?|study\w*|exams?|certification\w*|reading)\b/i,
  MIND: /\b(stress\w*|anxious|anxiety|meditat\w*|mood|calm|burn ?out|mind)\b/i,
  HOME: /\b(home|house|chores|repairs?|rent|cleaning|groceries)\b/i,
};

/** Pillars a message is about, so their memories are preferred (ARCHITECTURE §5.5). */
export function detectPillars(text: string): PillarKey[] {
  return PILLAR_KEYS.filter((key) => PILLAR_WORDS[key].test(text));
}
