import "server-only";
import type { PillarKey, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { isSimilar } from "./rules";

/** Memory retrieval for AI context and daily upkeep (ARCHITECTURE §9.6, DATABASE §16). */
const ALWAYS_LIMIT = 20;
const RELEVANT_LIMIT = 12;

/**
 * Pinned and profile memories always, then the most salient (and most recent)
 * for the relevant pillars, or overall. Health memories only for health
 * features. Marks the returned memories as used.
 */
export async function memoriesForContext(
  userId: string,
  options: { pillarKeys?: PillarKey[]; includeHealth?: boolean; limit?: number } = {},
  now = new Date(),
): Promise<Array<{ text: string; salience: number; pinned: boolean }>> {
  const base: Prisma.AiMemoryWhereInput = {
    userId,
    status: "ACTIVE",
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    ...(options.includeHealth ? {} : { NOT: { pillar: { key: "HEALTH" } } }),
  };
  const orderBy = [
    { salience: "desc" as const },
    { updatedAt: "desc" as const },
    { id: "asc" as const },
  ];
  const include = { pillar: { select: { key: true } } } as const;
  const [always, relevant] = await Promise.all([
    prisma.aiMemory.findMany({
      where: { ...base, AND: [{ OR: [{ pinned: true }, { sourceType: "PROFILE_IMPORT" }] }] },
      include,
      orderBy,
      take: ALWAYS_LIMIT,
    }),
    prisma.aiMemory.findMany({
      where: {
        ...base,
        pinned: false,
        ...(options.pillarKeys?.length ? { pillar: { key: { in: options.pillarKeys } } } : {}),
      },
      include,
      orderBy,
      take: options.limit ?? RELEVANT_LIMIT,
    }),
  ]);
  const byId = new Map([...always, ...relevant].map((r) => [r.id, r]));
  const rows = [...byId.values()];
  if (rows.length > 0) {
    await prisma.aiMemory.updateMany({
      where: { userId, id: { in: rows.map((r) => r.id) } },
      data: { lastUsedAt: now, useCount: { increment: 1 } },
    });
  }
  return rows.map((r) => ({
    text: `${r.content} (${r.kind.toLowerCase()}${r.pillar ? `, ${r.pillar.key.toLowerCase()}` : ""})`,
    salience: r.salience,
    pinned: r.pinned,
  }));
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
    take: options.limit ?? 8,
    select: { content: true },
  });
  return rows.map((r) => r.content);
}

/**
 * Daily upkeep: expired CONTEXT memories and unanswered proposals are removed,
 * and near-duplicate ACTIVE memories are merged into the newest one (highest
 * salience kept, pinned if either was).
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
        isSimilar(k.content, m.content),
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
      prisma.aiMemory.delete({ where: { id: m.id } }),
    ]);
    merged += 1;
  }
  return {
    memoriesExpired: expired.count,
    memoryProposalsExpired: proposals.count,
    memoriesMerged: merged,
  };
}
