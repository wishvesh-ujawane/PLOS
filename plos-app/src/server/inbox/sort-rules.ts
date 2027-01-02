import "server-only";
import { z } from "zod";
import { PILLAR_KEYS } from "@/lib/pillars";
import type { Suggestion } from "@/lib/validations/inbox";
import { MEMORY_KINDS } from "@/lib/validations/memory";
import { noteCreateSchema } from "@/lib/validations/note";
import type { ApprovalType } from "@/server/ai/actions/registry";
import { isSensitiveContent } from "@/server/ai/actions/risk";
import { violatesFinance, violatesHealth } from "@/server/ai/guardrails";

/** Pure rules for sorting a note into suggestions (V2 §9.1). */
const title = z.string().trim().min(1).max(200);
const pillar = z.enum(PILLAR_KEYS).nullable();

/** The most one part of a note can suggest; the prompt tells the AI. */
export const SORT_LIMITS = {
  tasks: 40,
  ideas: 20,
  people: 20,
  memories: 20,
  // Each carries more text than the others, and the whole answer must fit.
  notes: 10,
  decisions: 10,
} as const;

// A wrong label falls back rather than losing the item; an unknown sensitivity waits for review.
const task = z.object({ title, pillar: pillar.optional().catch(null) });
const idea = z.object({ text: z.string().trim().min(1).max(2000) });
const person = z.object({
  name: z.string().trim().min(1).max(100),
  relationship: z.string().trim().max(60).nullable().optional().catch(null),
});
const memory = z.object({
  kind: z.enum(MEMORY_KINDS),
  pillar: pillar.catch(null),
  content: z.string().trim().min(3).max(300),
  salience: z.number().int().min(1).max(5).catch(3),
  sensitivity: z.enum(["NORMAL", "PERSONAL", "SENSITIVE"]).catch("PERSONAL"),
});

// A Library item's own rules (lib/notes.ts); a field that breaks them is left empty.
const fields = noteCreateSchema.shape;
const note = z.object({
  title: fields.title,
  body: fields.body.catch(undefined),
  pillar: pillar.optional().catch(null),
});
const decision = note.extend({
  options: fields.options.catch(null),
  reasoning: fields.reasoning.catch(null),
  expected: fields.expected.catch(null),
});

/** Each item is checked on its own: the good ones are kept. */
function keep<T>(list: unknown[], schema: z.ZodType<T>, max: number): T[] {
  return list
    .flatMap((entry) => {
      const parsed = schema.safeParse(entry);
      return parsed.success ? [parsed.data] : [];
    })
    .slice(0, max);
}

const list = z.array(z.unknown()).nullish();

/** An answer with no list, or with items that are all unusable, is refused (and asked again). */
export const sortSchema = z
  .object({ tasks: list, ideas: list, people: list, memories: list, notes: list, decisions: list })
  .transform((raw, ctx) => {
    const given = Object.values(raw).filter((l) => Array.isArray(l));
    const sorted = {
      tasks: keep(raw.tasks ?? [], task, SORT_LIMITS.tasks),
      ideas: keep(raw.ideas ?? [], idea, SORT_LIMITS.ideas),
      people: keep(raw.people ?? [], person, SORT_LIMITS.people),
      memories: keep(raw.memories ?? [], memory, SORT_LIMITS.memories),
      notes: keep(raw.notes ?? [], note, SORT_LIMITS.notes),
      decisions: keep(raw.decisions ?? [], decision, SORT_LIMITS.decisions),
    };
    const empty = Object.values(sorted).every((l) => l.length === 0);
    if (given.length === 0 || (empty && given.some((l) => l.length > 0))) {
      ctx.addIssue({ code: "custom", message: "Send the lists with the fields asked for." });
      return z.NEVER;
    }
    const more = (Object.keys(SORT_LIMITS) as Array<keyof typeof SORT_LIMITS>).some(
      (key) => (raw[key]?.length ?? 0) >= SORT_LIMITS[key],
    );
    return { ...sorted, more };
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

/** A note and a decision are the same action; the screen names them apart. */
export function noteKindOf(type: string, payload: unknown): Pick<Suggestion, "noteKind"> {
  if (type !== "note.create") return {};
  const { kind } = (payload ?? {}) as { kind?: unknown };
  return { noteKind: kind === "DECISION" ? "DECISION" : "NOTE" };
}

/** What makes two suggestions the same one: the kind, and the title, text or name. */
export function suggestionKey(type: string, payload: unknown): string {
  const { title, text, name } = (payload ?? {}) as Record<string, unknown>;
  const words = String(title ?? text ?? name);
  return `${type}:${words.trim().replace(/\s+/g, " ").toLowerCase()}`;
}

/** Drops what is in `already` (keys) and repeats within the list itself. */
export function unseen<T extends { type: string; payload: unknown }>(
  actions: T[],
  already: Iterable<string>,
): T[] {
  const seen = new Set(already);
  return actions.filter((action) => {
    const key = suggestionKey(action.type, action.payload);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Letters and numbers only, so that case, punctuation and spacing don't matter. */
const plain = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()} `;

/**
 * B-09: what a decision says beyond what was decided (why, the other options, what is expected)
 * must be the owner's own words. Each line that isn't in the note is left out.
 */
export function quoted(text: string | null | undefined, note: string): string | null {
  const source = plain(note);
  const kept = (text ?? "")
    .split(/[\n;]/)
    .map((line) => line.trim())
    .filter((line) => plain(line).trim() !== "" && source.includes(plain(line)));
  return kept.length > 0 ? kept.join("\n") : null;
}

const filled = (fields: Record<string, string | null | undefined>) =>
  Object.fromEntries(
    Object.entries(fields).filter((field): field is [string, string] => Boolean(field[1])),
  );

/** The actions to propose from `text`; advice the app never gives is left out. */
export function actionsFrom(
  sorted: Sorted,
  text: string,
): Array<{
  type: "task.create" | "idea.create" | "person.create" | "note.create";
  payload: Record<string, string>;
}> {
  const libraryItems = [
    ...sorted.decisions.map(({ pillar, ...d }) => ({
      kind: "DECISION",
      ...d,
      options: quoted(d.options, text),
      reasoning: quoted(d.reasoning, text),
      expected: quoted(d.expected, text),
      pillarKey: pillar,
    })),
    ...sorted.notes.map(({ pillar, ...n }) => ({ kind: "NOTE", ...n, pillarKey: pillar })),
  ];
  return [
    ...sorted.tasks
      .filter((t) => safe(t.title))
      .map((t) => ({
        type: "task.create" as const,
        payload: filled({ title: t.title, pillarKey: t.pillar }),
      })),
    ...sorted.ideas
      .filter((i) => safe(i.text))
      .map((i) => ({ type: "idea.create" as const, payload: { text: i.text } })),
    ...sorted.people.map((p) => ({
      type: "person.create" as const,
      payload: filled({ name: p.name, relationship: p.relationship }),
    })),
    ...libraryItems
      .map(filled)
      .filter((payload) => safe(Object.values(payload).join("\n")))
      .map((payload) => ({ type: "note.create" as const, payload })),
  ];
}
