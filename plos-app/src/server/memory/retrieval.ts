import "server-only";
import type { PillarKey, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { isDuplicate, isHealthText } from "./rules";

/** Memory retrieval for AI context and daily upkeep (ARCHITECTURE §9.6, DATABASE §16). */
const ALWAYS_LIMIT = 20;
const RELEVANT_LIMIT = 12;
/** Memories without a pillar ("Prefers short answers") matter whatever the question is about. */
const GENERAL_LIMIT = 6;

export interface RetrievedMemory {
  id: string;
  text: string;
  salience: number;
  pinned: boolean;
}

/**
 * Health memories are left out unless the feature needs them: the Health
 * pillar's, and those without a pillar whose text is about health.
 */
function mayBeSent(
  m: { content: string; pillar: { key: string } | null },
  includeHealth: boolean,
): boolean {
  return includeHealth || (m.pillar ? m.pillar.key !== "HEALTH" : !isHealthText(m.content));
}

/**
 * Pinned and profile memories always, then the most salient (and most recent)
 * for the relevant pillars plus the top general ones, or overall. The caller
 * marks the ones it sends as used (`markMemoriesUsed`).
 */
export async function memoriesForContext(
  userId: string,
  options: { pillarKeys?: PillarKey[]; includeHealth?: boolean; limit?: number } = {},
  now = new Date(),
): Promise<RetrievedMemory[]> {
  const includeHealth = options.includeHealth ?? false;
  const base: Prisma.AiMemoryWhereInput = {
    userId,
    status: "ACTIVE",
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    ...(includeHealth ? {} : { NOT: { pillar: { key: "HEALTH" } } }),
  };
  const top = async (where: Prisma.AiMemoryWhereInput, limit: number) => {
    const rows = await prisma.aiMemory.findMany({
      where: { ...base, AND: [where] },
      include: { pillar: { select: { key: true } } },
      orderBy: [{ salience: "desc" }, { updatedAt: "desc" }, { id: "asc" }],
      // Room for the ones the health rule leaves out.
      take: includeHealth ? limit : limit * 3,
    });
    return rows.filter((m) => mayBeSent(m, includeHealth)).slice(0, limit);
  };
  const limit = options.limit ?? RELEVANT_LIMIT;
  const lists = await Promise.all([
    top({ pinned: true }, ALWAYS_LIMIT),
    top({ pinned: false, sourceType: "PROFILE_IMPORT" }, ALWAYS_LIMIT),
    ...(options.pillarKeys?.length
      ? [
          top({ pinned: false, pillar: { key: { in: options.pillarKeys } } }, limit),
          top({ pinned: false, pillarId: null }, GENERAL_LIMIT),
        ]
      : [top({ pinned: false }, limit)]),
  ]);
  const byId = new Map(lists.flat().map((r) => [r.id, r]));
  return [...byId.values()].map((r) => ({
    id: r.id,
    text: `${r.content} (${r.kind.toLowerCase()}${r.pillar ? `, ${r.pillar.key.toLowerCase()}` : ""})`,
    salience: r.salience,
    pinned: r.pinned,
  }));
}

/** Memory texts by id, for the replies that used them; ids that are gone are left out. */
export async function memoryTexts(userId: string, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.aiMemory.findMany({
    where: { userId, id: { in: ids } },
    select: { id: true, content: true },
  });
  return new Map(rows.map((r) => [r.id, r.content]));
}

/** Records that these memories were sent to the AI ("Last used"). */
export async function markMemoriesUsed(
  userId: string,
  ids: string[],
  now = new Date(),
): Promise<void> {
  if (ids.length === 0) return;
  await prisma.aiMemory.updateMany({
    where: { userId, id: { in: ids } },
    data: { lastUsedAt: now, useCount: { increment: 1 } },
  });
}
/**
 * Approved lessons from weekly reviews (F9, FR-AIM-06): ACTIVE memories from
 * source REVIEW, most salient first, for the review draft and Board wording.
 * Health lessons only for features that may see health.
 */
export async function reviewLessons(
  userId: string,
  options: { includeHealth?: boolean; limit?: number } = {},
  now = new Date(),
): Promise<string[]> {
  const rows = await prisma.aiMemory.findMany({
    where: {
      userId,
      status: "ACTIVE",
      sourceType: "REVIEW",
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      ...(options.includeHealth ? {} : { NOT: { pillar: { key: "HEALTH" } } }),
    },
    orderBy: [{ salience: "desc" }, { updatedAt: "desc" }, { id: "asc" }],
    take: (options.limit ?? 8) * 2,
    select: { content: true, pillar: { select: { key: true } } },
  });
  return rows
    .filter((r) => mayBeSent(r, options.includeHealth ?? false))
    .slice(0, options.limit ?? 8)
    .map((r) => r.content);
}

/** Earlier versions whose current memory is gone (expired or merged) have nothing to belong to. */
async function deleteOrphanedHistory(): Promise<void> {
  for (;;) {
    // Each pass frees the version before the ones it deletes.
    const { count } = await prisma.aiMemory.deleteMany({
      where: { status: "SUPERSEDED", supersededBy: { none: {} } },
    });
    if (count === 0) return;
  }
}

/**
 * Daily upkeep: expired CONTEXT memories and unanswered proposals are removed,
 * and near-duplicate ACTIVE memories are merged into the newest one (highest
 * salience kept, pinned if either was). Texts that negate each other are never
 * duplicates. How many proposals expired is logged (FR-APR-02).
 */
export async function runMemoryUpkeep(now = new Date()): Promise<{
  memoriesExpired: number;
  memoryProposalsExpired: number;
  memoriesMerged: number;
}> {
  const expired = await prisma.aiMemory.deleteMany({
    where: { status: "ACTIVE", pinned: false, expiresAt: { lte: now } },
  });
  const proposals = await prisma.aiMemory.deleteMany({
    where: { status: "PENDING", expiresAt: { lte: now } },
  });
  if (proposals.count > 0)
    logger.info("memory_proposals_expired", { job: "upkeep", count: proposals.count });
  const active = await prisma.aiMemory.findMany({
    where: { status: "ACTIVE" },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    select: {
      id: true,
      userId: true,
      kind: true,
      pillarId: true,
      content: true,
      salience: true,
      pinned: true,
    },
  });
  const kept: typeof active = [];
  let merged = 0;
  for (const m of active) {
    const keeper = kept.find(
      (k) =>
        k.userId === m.userId &&
        k.kind === m.kind &&
        k.pillarId === m.pillarId &&
        isDuplicate(k.content, m.content),
    );
    if (!keeper) {
      kept.push(m);
      continue;
    }
    keeper.salience = Math.max(keeper.salience, m.salience);
    keeper.pinned = keeper.pinned || m.pinned;
    await prisma.$transaction([
      prisma.aiMemory.update({
        where: { id: keeper.id },
        data: {
          salience: keeper.salience,
          pinned: keeper.pinned,
          ...(keeper.pinned ? { expiresAt: null } : {}),
        },
      }),
      // A replacement still waiting for the merged one now waits for the one that stays.
      prisma.aiMemory.updateMany({
        where: { userId: m.userId, status: "PENDING", supersedesId: m.id },
        data: { supersedesId: keeper.id },
      }),
      prisma.aiMemory.delete({ where: { id: m.id } }),
    ]);
    merged += 1;
  }
  await deleteOrphanedHistory();
  return {
    memoriesExpired: expired.count,
    memoryProposalsExpired: proposals.count,
    memoriesMerged: merged,
  };
}
