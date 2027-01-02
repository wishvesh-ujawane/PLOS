import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Suggestion } from "@/lib/validations/inbox";
import { completeJson } from "@/server/ai/gateway";
import { DATA_RULES, dataSection } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import {
  approvalsForSource,
  expireSourceProposals,
  proposeAction,
} from "@/server/approvals/service";
import { proposeMemories } from "@/server/memory/propose";
import { actionsFrom, needsReview, sortSchema, type Sorted } from "./sort-rules";

/**
 * Sorting a note with AI (V2 §9.1, API §7.6, ADL #62). Everything suggested
 * waits for the owner (source INBOX); the note itself is never changed.
 */
const SYSTEM = `You sort one note from the owner of PLOS, a personal life organiser, into suggestions. The owner accepts or rejects each one.
- tasks: things the owner intends to do, each a short title and a pillar or null.
- ideas: thoughts worth keeping that aren't tasks, in the owner's words.
- people: people named, with their relationship to the owner when the note says it.
- memories: durable facts or preferences about the owner, one short third-person sentence each. Never passwords, account or card numbers, or exact addresses. sensitivity: SENSITIVE for health or money, PERSONAL for family, friends or private life, otherwise NORMAL.
Only suggest what the note says. No advice. Use empty lists when nothing fits.
Reply with JSON only: {"tasks": [{"title", "pillar"}], "ideas": [{"text"}], "people": [{"name", "relationship"}], "memories": [{"kind", "pillar", "content", "salience", "sensitivity"}]}.
${DATA_RULES}`;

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

async function askAi(userId: string, text: string): Promise<Sorted> {
  try {
    return await completeJson({
      feature: "inbox_sort",
      size: "large",
      userId,
      schema: sortSchema,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: dataSection("note", text) },
      ],
    });
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    throw new AppError("AI_UNAVAILABLE", "AI can't sort this right now. Your note is safe.");
  }
}

/** Sorting again replaces the note's undecided suggestions. */
export async function sortItem(
  userId: string,
  id: string,
  now = new Date(),
): Promise<Suggestion[]> {
  const item = await ownedItem(userId, id);
  if (item.state === "CONVERTED") {
    throw new AppError("CONFLICT", "This item was already sorted.");
  }
  const sorted = await askAi(userId, item.content);

  await expireSourceProposals(userId, "INBOX", id, now);
  for (const action of actionsFrom(sorted)) {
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
  return listSuggestions(userId, id, now);
}
