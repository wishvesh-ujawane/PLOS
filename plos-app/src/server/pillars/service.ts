import "server-only";
import type { Pillar } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { ensureDefaultPillars } from "./defaults";

/** API representation (API §3.4): camelCase columns without `userId`. */
export interface PillarDto {
  id: string;
  key: Pillar["key"];
  name: string;
  icon: string;
  sortOrder: number;
  score: number | null;
  nowText: string | null;
  targetText: string | null;
  nextText: string | null;
  statusUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toPillarDto(p: Pillar): PillarDto {
  return {
    id: p.id,
    key: p.key,
    name: p.name,
    icon: p.icon,
    sortOrder: p.sortOrder,
    score: p.score,
    nowText: p.nowText,
    targetText: p.targetText,
    nextText: p.nextText,
    statusUpdatedAt: p.statusUpdatedAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

/** All 8 pillars in the owner's order. Missing defaults are created first. */
export async function listPillars(userId: string): Promise<PillarDto[]> {
  let rows = await prisma.pillar.findMany({ where: { userId }, orderBy: { sortOrder: "asc" } });
  if (rows.length < 8) {
    await ensureDefaultPillars(prisma, userId);
    rows = await prisma.pillar.findMany({ where: { userId }, orderBy: { sortOrder: "asc" } });
  }
  return rows.map(toPillarDto);
}

export interface PillarUpdate {
  name?: string;
  icon?: string;
  nowText?: string | null;
  targetText?: string | null;
  nextText?: string | null;
  expectedUpdatedAt?: string;
}

const STATUS_FIELDS = ["nowText", "targetText", "nextText"] as const;

/**
 * Rename, change the icon or autosave the status text (API §7.3). Another
 * user's id → NOT_FOUND. A stale `expectedUpdatedAt` → CONFLICT (API §3.5).
 */
export async function updatePillar(
  userId: string,
  id: string,
  input: PillarUpdate,
): Promise<PillarDto> {
  const current = await prisma.pillar.findFirst({ where: { id, userId } });
  if (!current) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");

  const touchesStatus = STATUS_FIELDS.some((f) => input[f] !== undefined);
  const blank = (v: string | null | undefined) =>
    v === undefined ? undefined : v?.trim() ? v.trim() : null;
  const data = {
    name: input.name?.trim(),
    icon: input.icon,
    nowText: blank(input.nowText),
    targetText: blank(input.targetText),
    nextText: blank(input.nextText),
    ...(touchesStatus ? { statusUpdatedAt: new Date() } : {}),
  };

  // Compare-and-set on updatedAt, so two devices never overwrite each other silently.
  const where = input.expectedUpdatedAt
    ? { id, userId, updatedAt: new Date(input.expectedUpdatedAt) }
    : { id, userId };
  const result = await prisma.pillar.updateMany({ where, data });
  if (result.count === 0) {
    throw new AppError("CONFLICT", "This pillar changed elsewhere. Reload to see the latest.");
  }
  return toPillarDto(await prisma.pillar.findUniqueOrThrow({ where: { id } }));
}

/** New order: `ids` must be exactly the owner's 8 pillar ids. */
export async function reorderPillars(userId: string, ids: string[]): Promise<PillarDto[]> {
  const owned = await prisma.pillar.findMany({ where: { userId }, select: { id: true } });
  const ownedIds = new Set(owned.map((p) => p.id));
  if (
    ids.length !== ownedIds.size ||
    new Set(ids).size !== ids.length ||
    !ids.every((id) => ownedIds.has(id))
  ) {
    throw new AppError("VALIDATION_FAILED", "Send every pillar exactly once.", {
      fields: { ids: "Send every pillar exactly once." },
    });
  }
  await prisma.$transaction(
    ids.map((id, index) => prisma.pillar.update({ where: { id }, data: { sortOrder: index } })),
  );
  return listPillars(userId);
}
