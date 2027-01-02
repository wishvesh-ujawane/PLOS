import "server-only";
import { z } from "zod";
import { PILLAR_KEYS } from "@/lib/pillars";
import { MEMORY_KINDS } from "@/lib/validations/memory";
import type { ApprovalType } from "@/server/ai/actions/registry";
import { isSensitiveContent } from "@/server/ai/actions/risk";
import { violatesFinance, violatesHealth } from "@/server/ai/guardrails";

/** Pure rules for sorting a note into suggestions (V2 §9.1). */
const title = z.string().trim().min(1).max(200);
const pillar = z.enum(PILLAR_KEYS).nullable().optional();

export const sortSchema = z.object({
  tasks: z.array(z.object({ title, pillar })).max(20),
  ideas: z.array(z.object({ text: z.string().trim().min(1).max(2000) })).max(10),
  people: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        relationship: z.string().trim().max(60).nullable().optional(),
      }),
    )
    .max(10),
  memories: z
    .array(
      z.object({
        kind: z.enum(MEMORY_KINDS),
        pillar: z.enum(PILLAR_KEYS).nullable(),
        content: z.string().trim().min(3).max(300),
        salience: z.number().int().min(1).max(5),
        sensitivity: z.enum(["NORMAL", "PERSONAL", "SENSITIVE"]),
      }),
    )
    .max(10),
});
export type Sorted = z.output<typeof sortSchema>;

const REVIEW_TYPES: ReadonlySet<ApprovalType> = new Set(["MONEY", "HEALTH", "PEOPLE"]);

/**
 * FR-INB-06: "Accept all" leaves these to be read first. Both checks are needed: the action's
 * type knows fewer money and health words than the risk rules do.
 */
export function needsReview(approvalType: ApprovalType, payload: unknown): boolean {
  if (REVIEW_TYPES.has(approvalType)) return true;
  return (
    typeof payload === "object" &&
    payload !== null &&
    isSensitiveContent(payload as Record<string, unknown>)
  );
}

const safe = (text: string) => !violatesFinance(text) && !violatesHealth(text);

/** The actions to propose; advice the app never gives is left out. */
export function actionsFrom(sorted: Sorted): Array<{
  type: "task.create" | "idea.create" | "person.create";
  payload: Record<string, string>;
}> {
  return [
    ...sorted.tasks
      .filter((t) => safe(t.title))
      .map((t) => ({
        type: "task.create" as const,
        payload: { title: t.title, ...(t.pillar ? { pillarKey: t.pillar } : {}) },
      })),
    ...sorted.ideas
      .filter((i) => safe(i.text))
      .map((i) => ({ type: "idea.create" as const, payload: { text: i.text } })),
    ...sorted.people.map((p) => ({
      type: "person.create" as const,
      payload: { name: p.name, ...(p.relationship ? { relationship: p.relationship } : {}) },
    })),
  ];
}
