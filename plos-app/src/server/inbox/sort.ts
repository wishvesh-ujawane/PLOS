import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { splitNote } from "@/lib/inbox-sort";
import { logger } from "@/lib/logger";
import type { SortResult, Suggestion } from "@/lib/validations/inbox";
import { completeJson } from "@/server/ai/gateway";
import { DATA_RULES, dataSection } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import {
  approvalsForSource,
  expireSourceProposals,
  proposeAction,
} from "@/server/approvals/service";
import { withdrawSuggestions } from "@/server/approvals/withdraw";
import { forgottenFrom } from "@/server/memory/forget";
import { proposeMemories } from "@/server/memory/propose";
import { contentKey } from "@/server/memory/rules";
import { madePrivateItem } from "@/server/notes/private";
import {
  actionsFrom,
  needsReview,
  noteKindOf,
  SORT_LIMITS,
  sortSchema,
  suggestionKey,
  unseen,
  type Sorted,
} from "./sort-rules";

/**
 * Sorting a note with AI (V2 §9.1, API §7.6, ADL #62). Everything suggested
 * waits for the owner (source INBOX); the note itself is never changed. A long
 * note is read in parts, one request and one AI call each.
 */
const SYSTEM = `You sort one note from the owner of PLOS, a personal life organiser, into suggestions. The owner accepts or rejects each one. The note may be one part of a longer one.
- tasks: things the owner intends to do, each a short title and a pillar or null.
- decisions: choices the owner says they have made, not things still to do. A short title; body: what was decided; reasoning: why; options: the other choices considered, one per line; expected: what they expect to happen. Copy reasoning, options and expected word for word from the note, or use null when the note doesn't say. Never invent or guess a reason.
- notes: knowledge worth keeping, such as something learned, a how-to or facts about a thing or a place. A short title, and body: the knowledge in the owner's own words, a few sentences.
- ideas: short thoughts to come back to that aren't tasks, decisions or knowledge, in the owner's words.
- people: people named, with their relationship to the owner when the note says it.
- memories: durable facts or preferences about the owner, one short third-person sentence each. Never passwords, account or card numbers, or exact addresses. sensitivity: SENSITIVE for health or money, PERSONAL for family, friends or private life, otherwise NORMAL.
Put each piece of the note in one list only: a decision or a note isn't also a task or an idea.
At most ${SORT_LIMITS.tasks} tasks, ${SORT_LIMITS.decisions} decisions, ${SORT_LIMITS.notes} notes, ${SORT_LIMITS.ideas} ideas, ${SORT_LIMITS.people} people and ${SORT_LIMITS.memories} memories. Leave out what the data section "already_suggested" lists.
Only suggest what the note says. No advice. Use empty lists when nothing fits.
Reply with JSON only: {"tasks": [{"title", "pillar"}], "decisions": [{"title", "body", "pillar", "options", "reasoning", "expected"}], "notes": [{"title", "body", "pillar"}], "ideas": [{"text"}], "people": [{"name", "relationship"}], "memories": [{"kind", "pillar", "content", "salience", "sensitivity"}]}.
${DATA_RULES}`;

/** How much of what was already suggested goes back to the AI. */
const ALREADY_LINES = 200;

async function ownedItem(userId: string, id: string) {
  const item = await prisma.inboxItem.findFirst({ where: { id, userId } });
  if (!item) throw new AppError("NOT_FOUND", "This inbox item doesn't exist.");
  return item;
}

/** What still waits for a decision from this note. */
export async function listSuggestions(
  userId: string,
  id: string,
  now = new Date(),
): Promise<Suggestion[]> {
  await ownedItem(userId, id);
  const [actions, memories] = await Promise.all([
    approvalsForSource(userId, "INBOX", id),
    prisma.aiMemory.findMany({
      where: {
        userId,
        status: "PENDING",
        sourceType: "INBOX",
        sourceId: id,
        expiresAt: { gt: now },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, content: true, sensitivity: true },
    }),
  ]);
  return [
    ...actions
      .filter((a) => a.status === "PENDING" && new Date(a.expiresAt) > now)
      .map((a) => ({
        id: a.id,
        kind: "ACTION" as const,
        type: a.type,
        title: a.title,
        needsReview: needsReview(a.approvalType, a.proposal),
        ...noteKindOf(a.type, a.proposal),
      })),
    ...memories.map((m) => ({
      id: m.id,
      kind: "MEMORY" as const,
      type: "memory.create",
      title: m.content,
      needsReview: m.sensitivity !== "NORMAL",
    })),
  ];
}

async function askAi(userId: string, text: string, already: string[]): Promise<Sorted> {
  const note = dataSection("note", text);
  try {
    return await completeJson({
      feature: "inbox_sort",
      size: "large",
      maxOutputTokens: 6_000,
      userId,
      schema: sortSchema,
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: already.length
            ? `${note}\n${dataSection("already_suggested", already.join("\n"))}`
            : note,
        },
      ],
    });
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    throw new AppError(
      error.code,
      error.code === "AI_INVALID_OUTPUT"
        ? "The AI's answer couldn't be used. Try again."
        : "AI can't be reached right now. Your note is safe.",
    );
  }
}

/**
 * What this note has suggested that a new answer must not repeat: what the owner decided and,
 * after part 1 (which replaces the undecided ones), what still waits.
 */
async function alreadySuggested(userId: string, id: string, part: number, now: Date) {
  const [all, memories] = await Promise.all([
    approvalsForSource(userId, "INBOX", id),
    prisma.aiMemory.findMany({
      where: { userId, sourceType: "INBOX", sourceId: id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { content: true },
    }),
  ]);
  const actions = all.filter((a) =>
    a.status === "PENDING" ? part > 1 && new Date(a.expiresAt) > now : a.status !== "EXPIRED",
  );
  return {
    keys: actions.map((a) => suggestionKey(a.type, a.proposal)),
    lines: [
      // One whose words were deleted has only its type left.
      ...actions
        .filter((a) => a.title !== a.type)
        .map((a) => `${a.type.split(".")[0]}: ${a.title}`),
      ...memories.map((m) => `memory: ${m.content}`),
    ]
      .slice(-ALREADY_LINES)
      .map((line) => line.slice(0, 200)),
  };
}

/**
 * Sorts one part of the note (API §7.6). Part 1 replaces the note's undecided actions; later
 * parts add to them.
 */
export async function sortItem(
  userId: string,
  id: string,
  part = 1,
  now = new Date(),
): Promise<SortResult> {
  const item = await ownedItem(userId, id);
  // "To Library" converts the item, so this also keeps its text from the AI.
  if (item.state === "CONVERTED") {
    throw new AppError("CONFLICT", "This item was already sorted.");
  }
  if (await madePrivateItem(userId, id)) {
    throw new AppError(
      "CONFLICT",
      "A Library item made from this has “Don't use with AI” on, so PLOS doesn't send it to the AI.",
    );
  }
  const parts = splitNote(item.content);
  const text = parts[part - 1];
  if (text === undefined) {
    const message = "This note doesn't have that part.";
    throw new AppError("VALIDATION_FAILED", message, { fields: { part: message } });
  }
  const already = await alreadySuggested(userId, id, part, now);
  const sorted = await askAi(userId, text, already.lines);

  if (part === 1) await expireSourceProposals(userId, "INBOX", id, now);
  // Made from this note before and then deleted by the owner (C-07).
  const forgotten = await forgottenFrom(userId, { type: "INBOX", id });
  const fresh = unseen(actionsFrom(sorted, text), already.keys).filter(
    (a) => !forgotten.has(contentKey(suggestionKey(a.type, a.payload))),
  );
  for (const action of fresh) {
    await proposeAction(userId, { ...action, sourceType: "INBOX", sourceId: id }, now).catch(
      (error: unknown) => {
        if (!(error instanceof AppError)) throw error;
        logger.warn("inbox_sort_item_skipped", { userId, errorCode: error.code });
      },
    );
  }
  await proposeMemories(
    userId,
    sorted.memories.map(({ pillar, ...m }) => ({ ...m, pillarKey: pillar })),
    { type: "INBOX", id },
    now,
    { allPending: true },
  );
  // Deleted while the AI was reading it: nothing of it may stay waiting (C-07).
  if (!(await prisma.inboxItem.count({ where: { id, userId } }))) {
    await prisma.$transaction((tx) => withdrawSuggestions(tx, userId, "INBOX", id, now));
    throw new AppError("NOT_FOUND", "This inbox item was deleted.");
  }
  return {
    suggestions: await listSuggestions(userId, id, now),
    part,
    parts: parts.length,
    more: sorted.more,
  };
}
